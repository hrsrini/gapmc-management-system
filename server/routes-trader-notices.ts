import type { Express, Request, Response } from "express";
import multer from "multer";
import { sendApiError } from "./api-errors";
import { writeAuditLog } from "./audit";
import {
  activateTemplate,
  generateNotices,
  isNoticeAdmin,
  listEligibleTraders,
  listNoticeHistory,
  listTemplates,
  loadBatchZip,
  loadNoticePdf,
  loadTemplateFile,
  noticeContext,
  parseType,
  previewTemplate,
  regenerateNotice,
  saveTemplateMapping,
  uploadTemplate,
  NOTICE_SOURCE_FIELDS,
} from "./trader-notice-service";
import { defaultMapping, validateTemplatePlaceholders } from "./trader-notice-docx";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function requireAdmin(req: Request, res: Response): boolean {
  if (isNoticeAdmin(req)) return true;
  sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Template management is restricted to Administrators.");
  return false;
}

export function registerTraderNoticeRoutes(app: Express) {
  app.get("/api/ioms/trader-notices/context", async (_req, res) => {
    try {
      res.json(await noticeContext());
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to load notice context");
    }
  });

  app.get("/api/ioms/trader-notices/traders", async (req, res) => {
    try {
      const noticeType = parseType(req.query.noticeType);
      const data = await listEligibleTraders(req, {
        noticeType,
        locationId: String(req.query.locationId ?? "ALL"),
        statusFilter: String(req.query.statusFilter ?? "Both"),
        q: String(req.query.q ?? ""),
      });
      res.json(data);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to list traders for notices");
    }
  });

  app.post("/api/ioms/trader-notices/generate", async (req, res) => {
    try {
      const result = await generateNotices(req, req.body ?? {});
      if ("needsConfirm" in result && result.needsConfirm) {
        return res.status(409).json(result);
      }
      await writeAuditLog(req, {
        module: "M-02",
        action: result && "outsideSchedule" in result && result.outsideSchedule
          ? "TRADER_NOTICE_GENERATE_OUTSIDE_SCHEDULE"
          : "TRADER_NOTICE_GENERATE",
        recordId: "batchId" in result ? String(result.batchId) : undefined,
        afterValue: result,
      });
      res.json(result);
    } catch (e) {
      const err = e as { status?: number; message?: string };
      console.error(e);
      sendApiError(res, err.status ?? 500, "NOTICE_GENERATE_FAILED", err.message ?? "Notice generation failed");
    }
  });

  app.get("/api/ioms/trader-notices/history", async (req, res) => {
    try {
      res.json({ rows: await listNoticeHistory(req, req.query as Record<string, unknown>) });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to load notice history");
    }
  });

  app.get("/api/ioms/trader-notices/batches/:id/zip", async (req, res) => {
    try {
      const zip = await loadBatchZip(req, req.params.id);
      if (!zip) return sendApiError(res, 404, "NOT_FOUND", "No successful notices are available for download");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${zip.fileName}"`);
      res.send(zip.buffer);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to download notices");
    }
  });

  app.get("/api/ioms/trader-notices/:id/pdf", async (req, res) => {
    try {
      const pdf = await loadNoticePdf(req, req.params.id);
      if (!pdf) return sendApiError(res, 404, "NOT_FOUND", "Notice PDF not found");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${pdf.fileName}"`);
      res.send(pdf.buffer);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to download notice");
    }
  });

  app.post("/api/ioms/trader-notices/:id/regenerate", async (req, res) => {
    try {
      const result = await regenerateNotice(req, req.params.id);
      await writeAuditLog(req, {
        module: "M-02",
        action: "TRADER_NOTICE_REGENERATE",
        recordId: req.params.id,
        afterValue: result,
      });
      res.json(result);
    } catch (e) {
      const err = e as { status?: number; message?: string };
      sendApiError(res, err.status ?? 500, "NOTICE_REGENERATE_FAILED", err.message ?? "Regeneration failed");
    }
  });

  app.get("/api/ioms/trader-notice-templates", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const rows = await listTemplates();
      res.json({
        sourceFields: NOTICE_SOURCE_FIELDS,
        defaultMapping: defaultMapping(),
        rows: rows.map((row) => ({
          ...row,
          placeholders: JSON.parse(row.placeholdersJson || "[]"),
          mapping: JSON.parse(row.mappingJson || "{}"),
          validation: validateTemplatePlaceholders(parseType(row.noticeType), JSON.parse(row.placeholdersJson || "[]")),
        })),
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to load templates");
    }
  });

  app.post("/api/ioms/trader-notice-templates", upload.single("file"), async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const file = req.file;
      if (!file) return sendApiError(res, 400, "FILE_REQUIRED", "Upload a Word .docx template");
      const result = await uploadTemplate({
        noticeType: parseType(req.body?.noticeType),
        fileName: file.originalname,
        buffer: file.buffer,
        userId: req.user!.id,
      });
      await writeAuditLog(req, {
        module: "M-02",
        action: "TRADER_NOTICE_TEMPLATE_UPLOAD",
        recordId: result.id,
        afterValue: result,
      });
      res.json(result);
    } catch (e) {
      const err = e as { status?: number; message?: string };
      sendApiError(res, err.status ?? 500, "TEMPLATE_UPLOAD_FAILED", err.message ?? "Template upload failed");
    }
  });

  app.put("/api/ioms/trader-notice-templates/:id/mapping", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const mapping = (req.body?.mapping ?? {}) as Record<string, string>;
      await saveTemplateMapping(req.params.id, mapping);
      await writeAuditLog(req, {
        module: "M-02",
        action: "TRADER_NOTICE_TEMPLATE_MAPPING",
        recordId: req.params.id,
        afterValue: mapping,
      });
      res.json({ ok: true });
    } catch (e) {
      const err = e as { status?: number; message?: string };
      sendApiError(res, err.status ?? 500, "TEMPLATE_MAPPING_FAILED", err.message ?? "Failed to save mapping");
    }
  });

  app.post("/api/ioms/trader-notice-templates/:id/activate", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      await activateTemplate(req.params.id, req.user!.id);
      await writeAuditLog(req, {
        module: "M-02",
        action: "TRADER_NOTICE_TEMPLATE_ACTIVATE",
        recordId: req.params.id,
      });
      res.json({ ok: true });
    } catch (e) {
      const err = e as { status?: number; message?: string; validation?: unknown };
      sendApiError(res, err.status ?? 500, "TEMPLATE_ACTIVATE_FAILED", err.message ?? "Failed to activate template");
    }
  });

  app.get("/api/ioms/trader-notice-templates/:id/preview", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const preview = await previewTemplate(req.params.id);
      if ("error" in preview) return sendApiError(res, 400, "TEMPLATE_PREVIEW_FAILED", preview.error);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", "inline; filename=template-preview.pdf");
      res.send(preview.pdf);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to preview template");
    }
  });

  app.get("/api/ioms/trader-notice-templates/:id/file", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const file = await loadTemplateFile(req.params.id);
      if (!file) return sendApiError(res, 404, "NOT_FOUND", "Template file not found");
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to download template");
    }
  });
}
