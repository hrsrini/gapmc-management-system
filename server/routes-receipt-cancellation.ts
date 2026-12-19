import type { Express, Request } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { cancellationRequestStatusLabel } from "@shared/receipt-cancellation";
import { sendApiError } from "./api-errors";
import { getRequestClientIp, writeAuditLog } from "./audit";
import { ensureReceiptCancellationSchema } from "./receipt-cancellation-schema";
import {
  decideCancellationRequest,
  evaluateReceiptCancellationEligibility,
  getCancellationRequestBundle,
  listCancellationRegister,
  listCancellationRequests,
  loadIrcarActor,
  readCancellationDocument,
  saveCancellationDraft,
  submitCancellationRequest,
  uploadCancellationDocument,
  verifyCancellationRequest,
  withdrawCancellationRequest,
  writeCancellationLog,
} from "./receipt-cancellation-service";
import { storage } from "./storage";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function actorFrom(req: Request) {
  if (!req.user) return null;
  return loadIrcarActor(req.user);
}

function requireView(actor: Awaited<ReturnType<typeof loadIrcarActor>> | null, res: Parameters<typeof sendApiError>[0]) {
  if (!actor?.canView) {
    sendApiError(res, 403, "FORBIDDEN", "Only Head Office Accounts staff, audit, or an administrator can open receipt cancellation.");
    return false;
  }
  return true;
}

export function registerReceiptCancellationRoutes(app: Express): void {
  void ensureReceiptCancellationSchema().catch((e) => console.error("[ircar] schema ensure failed", e));

  app.get("/api/ioms/receipt-cancellations/me", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      res.json(actor);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to load cancellation role");
    }
  });

  app.get("/api/ioms/receipt-cancellations/eligibility", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      const receiptNo = String(req.query.receiptNo ?? "").trim();
      if (!receiptNo) return sendApiError(res, 400, "RECEIPT_NO_REQUIRED", "Receipt number is required");
      const result = await evaluateReceiptCancellationEligibility({
        receiptNo,
        actor,
        ip: getRequestClientIp(req),
        log: true,
      });
      res.json({
        eligible: result.eligible,
        blockMessage: result.blockMessage,
        checks: result.checks,
        details: result.details,
        existingRequestId: result.existingRequestId,
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Eligibility check failed");
    }
  });

  app.get("/api/ioms/receipt-cancellations", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      if (String(req.query.scope ?? "") === "register") {
        const rows = await listCancellationRegister(actor, {
          from: String(req.query.from ?? ""),
          to: String(req.query.to ?? ""),
          locationId: String(req.query.locationId ?? ""),
          revenueHead: String(req.query.revenueHead ?? ""),
          status: String(req.query.status ?? ""),
          user: String(req.query.user ?? ""),
          q: String(req.query.q ?? ""),
        });
        res.json(rows);
        return;
      }
      const rows = await listCancellationRequests(actor);
      res.json(rows);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to list cancellation requests");
    }
  });

  app.get("/api/ioms/receipt-cancellations/register/export", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      const rows = await listCancellationRegister(actor, {
        from: String(req.query.from ?? ""),
        to: String(req.query.to ?? ""),
        locationId: String(req.query.locationId ?? ""),
        revenueHead: String(req.query.revenueHead ?? ""),
        status: String(req.query.status ?? ""),
        user: String(req.query.user ?? ""),
        q: String(req.query.q ?? ""),
      });
      await writeCancellationLog({
        action: "RegisterExported",
        actor,
        remark: String(req.query.format ?? "xlsx"),
        ip: getRequestClientIp(req),
      });
      const format = String(req.query.format ?? "xlsx");
      if (format === "pdf") {
        const { loadPdfDocumentConstructor } = await import("./pdfkit-loader");
        const PDFDocument = await loadPdfDocumentConstructor();
        const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 28 });
        const chunks: Buffer[] = [];
        doc.on("data", (c: Buffer) => chunks.push(c));
        const done = new Promise<Buffer>((resolve, reject) => {
          doc.on("end", () => resolve(Buffer.concat(chunks)));
          doc.on("error", reject);
        });
        doc.fontSize(12).text("Receipt Cancellation Register");
        doc.moveDown(0.5);
        doc.fontSize(8);
        for (const row of rows) {
          doc.text(
            `${row.cancellationRef ?? "—"}  ${row.requestNo ?? "Draft"}  ${row.receiptNo}  ${String(row.payerName ?? "")}  ${row.reasonCategory ?? ""}  ${cancellationRequestStatusLabel(row.status)}`,
          );
        }
        doc.end();
        const pdf = await done;
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="cancellation-register.pdf"');
        res.send(pdf);
        return;
      }
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Cancellation register");
      ws.addRow([
        "Cancellation ref",
        "Request no",
        "Receipt no",
        "Receipt date",
        "Payer",
        "Type head",
        "Payment mode",
        "Amount",
        "Reason",
        "Initiated by",
        "Initiated at",
        "Verified by",
        "Verified at",
        "Approved or rejected by",
        "Decided at",
        "Cancelled at",
        "Reversal ref",
        "Status",
      ]);
      for (const row of rows) {
        ws.addRow([
          row.cancellationRef ?? "",
          row.requestNo ?? "",
          row.receiptNo,
          row.receiptDate ?? "",
          row.payerName ?? "",
          row.revenueHead ?? "",
          row.paymentMode ?? "",
          row.totalAmount ?? "",
          row.reason ?? "",
          row.initiatedByName ?? "",
          row.initiatedAt ?? "",
          row.verifiedByName ?? "",
          row.verifiedAt ?? "",
          row.decidedByName ?? "",
          row.decidedAt ?? "",
          row.cancelledAt ?? "",
          row.reversalRef ?? "",
          cancellationRequestStatusLabel(row.status),
        ]);
      }
      const buf = Buffer.from(await wb.xlsx.writeBuffer());
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", 'attachment; filename="cancellation-register.xlsx"');
      res.send(buf);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to export cancellation register");
    }
  });

  app.get("/api/ioms/receipt-cancellations/documents/:documentId", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      const doc = await readCancellationDocument(String(req.params.documentId));
      if (!doc) return sendApiError(res, 404, "NOT_FOUND", "Document not found");
      await writeCancellationLog({
        action: "DocumentViewed",
        actor,
        remark: doc.fileName,
        ip: getRequestClientIp(req),
      });
      res.setHeader("Content-Type", doc.contentType);
      res.setHeader("Content-Disposition", `inline; filename="${doc.fileName.replace(/"/g, "")}"`);
      res.send(doc.buffer);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to open document");
    }
  });

  app.get("/api/ioms/receipt-cancellations/:id/record", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      const bundle = await getCancellationRequestBundle(String(req.params.id), actor);
      if (!bundle) return sendApiError(res, 404, "NOT_FOUND", "Request not found");
      const record = bundle.documents.find((d) => d.documentType === "CancellationRecord");
      if (!record) return sendApiError(res, 404, "NOT_FOUND", "Cancellation record is available after approval.");
      const doc = await readCancellationDocument(record.id);
      if (!doc) return sendApiError(res, 404, "NOT_FOUND", "Cancellation record not found");
      await writeCancellationLog({
        requestId: bundle.request.id,
        receiptId: bundle.request.receiptId,
        requestNo: bundle.request.requestNo,
        action: "CancellationRecordExported",
        actor,
        remark: bundle.request.cancellationRef,
        ip: getRequestClientIp(req),
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${doc.fileName.replace(/"/g, "")}"`);
      res.send(doc.buffer);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to export cancellation record");
    }
  });

  app.get("/api/ioms/receipt-cancellations/:id", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!requireView(actor, res) || !actor) return;
      const bundle = await getCancellationRequestBundle(String(req.params.id), actor);
      if (!bundle) return sendApiError(res, 404, "NOT_FOUND", "Request not found");
      res.json(bundle);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to load request");
    }
  });

  app.post("/api/ioms/receipt-cancellations", async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      const body = req.body as Record<string, unknown>;
      const row = await saveCancellationDraft({
        actor,
        requestId: typeof body.requestId === "string" ? body.requestId : undefined,
        receiptNo: String(body.receiptNo ?? ""),
        body,
        ip: getRequestClientIp(req),
      });
      await writeAuditLog(req, { module: "Receipts", action: "CancellationDraft", recordId: row.id, afterValue: row });
      res.json(row);
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_SAVE_FAILED", e instanceof Error ? e.message : "Save failed");
    }
  });

  app.post("/api/ioms/receipt-cancellations/:id/documents", upload.single("file"), async (req, res) => {
    try {
      await ensureReceiptCancellationSchema();
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      if (!req.file) return sendApiError(res, 400, "FILE_REQUIRED", "Choose a PDF, JPG, or PNG file.");
      await uploadCancellationDocument({
        actor,
        requestId: String(req.params.id),
        documentType: String(req.body.documentType ?? ""),
        fileName: req.file.originalname,
        contentType: req.file.mimetype,
        buffer: req.file.buffer,
        ip: getRequestClientIp(req),
      });
      res.json({ ok: true });
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_UPLOAD_FAILED", e instanceof Error ? e.message : "Upload failed");
    }
  });

  app.post("/api/ioms/receipt-cancellations/:id/submit", async (req, res) => {
    try {
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      const row = await submitCancellationRequest({ actor, requestId: String(req.params.id), ip: getRequestClientIp(req) });
      await storage.createActivityLog({
        action: "Cancellation submitted",
        module: "Receipts",
        user: actor.name,
        timestamp: new Date().toISOString(),
        details: `${row.requestNo} for ${row.receiptNo} is pending verification.`,
      });
      res.json(row);
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_SUBMIT_FAILED", e instanceof Error ? e.message : "Submit failed");
    }
  });

  app.post("/api/ioms/receipt-cancellations/:id/withdraw", async (req, res) => {
    try {
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      const row = await withdrawCancellationRequest({ actor, requestId: String(req.params.id), ip: getRequestClientIp(req) });
      res.json(row);
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_WITHDRAW_FAILED", e instanceof Error ? e.message : "Withdraw failed");
    }
  });

  app.post("/api/ioms/receipt-cancellations/:id/verify", async (req, res) => {
    try {
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      const body = req.body as { action?: string; remark?: string; checklist?: Record<string, boolean> };
      const action = body.action === "return" || body.action === "reject" ? body.action : "verify";
      const row = await verifyCancellationRequest({
        actor,
        requestId: String(req.params.id),
        action,
        remark: String(body.remark ?? ""),
        checklist: body.checklist ?? {},
        ip: getRequestClientIp(req),
      });
      await storage.createActivityLog({
        action: `Cancellation ${action}`,
        module: "Receipts",
        user: actor.name,
        timestamp: new Date().toISOString(),
        details: `${row.requestNo ?? row.id} is now ${cancellationRequestStatusLabel(row.status)}.`,
      });
      res.json(row);
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_VERIFY_FAILED", e instanceof Error ? e.message : "Verification failed");
    }
  });

  app.post("/api/ioms/receipt-cancellations/:id/decide", async (req, res) => {
    try {
      const actor = await actorFrom(req);
      if (!actor) return sendApiError(res, 401, "UNAUTHENTICATED", "Sign in required");
      const body = req.body as { action?: string; reason?: string };
      const row = await decideCancellationRequest({
        actor,
        requestId: String(req.params.id),
        action: body.action === "reject" ? "reject" : "approve",
        reason: String(body.reason ?? ""),
        ip: getRequestClientIp(req),
      });
      await storage.createActivityLog({
        action: body.action === "reject" ? "Cancellation rejected" : "Cancellation approved",
        module: "Receipts",
        user: actor.name,
        timestamp: new Date().toISOString(),
        details: `${row.receiptNo} ${cancellationRequestStatusLabel(row.status)}.`,
      });
      res.json(row);
    } catch (e) {
      sendApiError(res, 400, "CANCELLATION_DECIDE_FAILED", e instanceof Error ? e.message : "Decision failed");
    }
  });
}
