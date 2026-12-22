/**
 * IOMS M-09: Correspondence Management (Dak) API routes.
 * Tables: dak_inward, dak_outward, dak_action_log, dak_escalations.
 *
 * Location mapping (yardId):
 * - Inward: Receiving Location
 * - Outward: Dispatching Location
 * Non-admin: stamped from Active Login Location; lists filter by that location (not by creator).
 * Each location, including Head Office, sees only its own inward and outward entries.
 * Admin: may choose any location on save; may view all locations (optional ?yardId= filter).
 */
import type { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import { eq, desc, and, inArray, isNotNull, lte, ne, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "./db";
import { dakInward, dakOutward, dakActionLog, dakEscalations, employees } from "@shared/db-schema";
import { nanoid } from "nanoid";
import { sendApiError } from "./api-errors";
import { writeAuditLog } from "./audit";
import { generateNextTapalRef } from "./dak-diary-sequence";
import { routeParamString } from "./route-params";
import {
  contentTypeForVoucherAttachment,
  extFromVoucherAttachmentMime,
  isAllowedVoucherAttachmentFileName,
} from "./voucher-attachment-storage";
import { readDakAttachmentBuffer, unlinkDakAttachmentIfExists, writeDakAttachmentBuffer } from "./dak-attachment-storage";
import { todayYmdLocal } from "@shared/app-timezone";

const MAX_DAK_ATTACHMENTS = 20;

const dakAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter(_req, file, cb) {
    if (extFromVoucherAttachmentMime(file.mimetype)) return cb(null, true);
    cb(new Error("DAK_ATTACHMENT_MIME"));
  },
});

function multerDakAttachments(req: Request, res: Response, next: NextFunction): void {
  dakAttachmentUpload.array("files", 5)(req, res, (err: unknown) => {
    if (!err) return next();
    const msg = err instanceof Error ? err.message : "Upload failed";
    if (msg === "DAK_ATTACHMENT_MIME") {
      return sendApiError(res, 400, "DAK_ATTACHMENT_MIME", "Only PDF, PNG, or JPEG files are allowed.");
    }
    if (err && typeof err === "object" && (err as { code?: string }).code === "LIMIT_FILE_SIZE") {
      return sendApiError(res, 400, "DAK_ATTACHMENT_TOO_LARGE", "Each file must be 8 MB or smaller.");
    }
    console.error(err);
    return sendApiError(res, 400, "DAK_ATTACHMENT_UPLOAD_FAILED", msg);
  });
}

function isDakAdmin(req: Express.Request): boolean {
  return Boolean(req.user?.isAdmin);
}

/**
 * Correspondence is independent per location.
 * Non-admin users, including Head Office, are limited to the Active Login Location.
 * Do not use req.scopedLocationIds here: a Head Office login expands that list to every active location.
 */
function getDakScopedIds(req: Express.Request): string[] {
  const active = String(
    req.user?.activeLoginLocationId ??
      (req.session as { activeLoginLocationId?: string } | undefined)?.activeLoginLocationId ??
      "",
  ).trim();
  return active ? [active] : [];
}

/**
 * Access by Receiving/Dispatching location — not by who created the record.
 * Admin: all locations. Non-admin: Active Login Location only; null yardId is out of scope.
 */
function dakYardInScope(req: Express.Request, yardId: string | null): boolean {
  if (isDakAdmin(req)) return true;
  if (yardId == null || !String(yardId).trim()) return false;
  const scopedIds = getDakScopedIds(req);
  if (scopedIds.length === 0) return false;
  return scopedIds.includes(String(yardId).trim());
}

/** List/report yard filter. Optional filterYardId further narrows (Admin location picker). */
function dakLocationListCondition(
  req: Express.Request,
  yardIdColumn: AnyPgColumn,
  filterYardId?: string | null,
): SQL | undefined {
  const filter = filterYardId != null && String(filterYardId).trim() ? String(filterYardId).trim() : null;
  if (isDakAdmin(req)) {
    return filter ? eq(yardIdColumn, filter) : undefined;
  }
  const scopedIds = getDakScopedIds(req);
  if (scopedIds.length === 0) return sql`false`;
  if (filter) {
    if (!scopedIds.includes(filter)) return sql`false`;
    return eq(yardIdColumn, filter);
  }
  return inArray(yardIdColumn, scopedIds);
}

type ResolveDakLocationResult =
  | { ok: true; yardId: string }
  | { ok: false; status: number; code: string; message: string };

/**
 * Resolve Receiving (inward) / Dispatching (outward) location for create/update.
 * Non-admin: Active Login Location. Admin: required body.yardId (dropdown).
 */
function resolveDakLocationYardId(
  req: Express.Request,
  bodyYardId: unknown,
  opts?: { existingYardId?: string | null },
): ResolveDakLocationResult {
  if (isDakAdmin(req)) {
    const fromBody =
      bodyYardId != null && String(bodyYardId).trim() ? String(bodyYardId).trim() : null;
    const yardId = fromBody ?? (opts?.existingYardId != null ? String(opts.existingYardId).trim() || null : null);
    if (!yardId) {
      return {
        ok: false,
        status: 400,
        code: "DAK_LOCATION_REQUIRED",
        message: "Select Receiving Location (Inward) or Dispatching Location (Outward).",
      };
    }
    return { ok: true, yardId };
  }

  const active = String(
    req.user?.activeLoginLocationId ??
      (req.session as { activeLoginLocationId?: string } | undefined)?.activeLoginLocationId ??
      "",
  ).trim();
  if (!active) {
    return {
      ok: false,
      status: 400,
      code: "DAK_LOCATION_REQUIRED",
      message: "Active Login Location is required to save Tapal records.",
    };
  }
  // On update: keep Receiving/Dispatching location if the user can still access that record.
  const existing =
    opts?.existingYardId != null && String(opts.existingYardId).trim()
      ? String(opts.existingYardId).trim()
      : "";
  if (existing && dakYardInScope(req, existing)) {
    return { ok: true, yardId: existing };
  }
  return { ok: true, yardId: active };
}

function todayUtcYmd(): string {
  return todayYmdLocal();
}

export function registerDakRoutes(app: Express) {
  const now = () => new Date().toISOString();

  app.get("/api/ioms/dak/inward", async (req, res) => {
    try {
      const status = req.query.status as string | undefined;
      const yardId = req.query.yardId as string | undefined;
      const subjectQ = (req.query.subject as string | undefined)?.trim();
      const assignedToMe =
        req.query.assignedToMe === "1" || String(req.query.assignedToMe ?? "").toLowerCase() === "true";
      const conditions = [];
      const locScope = dakLocationListCondition(req, dakInward.yardId, yardId);
      if (locScope) conditions.push(locScope);
      if (status) conditions.push(eq(dakInward.status, status));
      if (subjectQ) {
        conditions.push(sql`position(lower(${subjectQ}) in lower(${dakInward.subject})) > 0`);
      }
      if (assignedToMe) {
        const u = req.user;
        const candidates = [u?.id, u?.email, u?.name, u?.employeeId].filter((x): x is string =>
          Boolean(x && String(x).trim()),
        );
        // Also match employee display name / empId so Marked To (employee full name) appears in My Pending
        if (u?.employeeId) {
          const [emp] = await db
            .select({
              id: employees.id,
              empId: employees.empId,
              firstName: employees.firstName,
              middleName: employees.middleName,
              surname: employees.surname,
            })
            .from(employees)
            .where(eq(employees.id, u.employeeId))
            .limit(1);
          if (emp) {
            const fullName = [emp.firstName, emp.middleName, emp.surname]
              .filter(Boolean)
              .join(" ")
              .replace(/\s+/g, " ")
              .trim();
            if (fullName) candidates.push(fullName);
            if (emp.empId) candidates.push(String(emp.empId));
            candidates.push(emp.id);
          }
        }
        const uniq = Array.from(new Set(candidates.map((c) => String(c).trim()).filter(Boolean)));
        if (uniq.length > 0) {
          conditions.push(inArray(dakInward.assignedTo, uniq));
          conditions.push(ne(dakInward.status, "Closed"));
        }
      }
      const base = db.select().from(dakInward).orderBy(desc(dakInward.receivedDate));
      const list = conditions.length > 0 ? await base.where(and(...conditions)) : await base;
      res.json(list);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch inward dak");
    }
  });

  /**
   * Inward Register report (print/paste): Inward No., Date, From, Address, Subject, Mode of Receipt.
   * Excludes Status. format=json|xlsx|pdf. Date filter: mode=date|range.
   */
  app.get("/api/ioms/dak/inward/register-report", async (req, res) => {
    try {
      const modeRaw = String(req.query.mode ?? "date").trim().toLowerCase();
      const mode = modeRaw === "range" ? "range" : "date";
      const format = String(req.query.format ?? "json").trim().toLowerCase();
      const filterYardId = req.query.yardId != null ? String(req.query.yardId) : undefined;
      const {
        buildDakInwardRegisterReport,
        buildDakInwardRegisterAoa,
        generateDakInwardRegisterPdf,
      } = await import("./dak-inward-register-report");

      let payload;
      try {
        payload = await buildDakInwardRegisterReport({
          mode,
          date: req.query.date != null ? String(req.query.date) : undefined,
          fromDate: req.query.fromDate != null ? String(req.query.fromDate) : undefined,
          toDate: req.query.toDate != null ? String(req.query.toDate) : undefined,
          subject: req.query.subject != null ? String(req.query.subject) : undefined,
          // Only Admin may choose another Receiving Location. Others stay on Active Login Location.
          yardId: isDakAdmin(req) ? filterYardId : undefined,
          scopedLocationIds: isDakAdmin(req) ? undefined : getDakScopedIds(req),
          adminUnrestricted: isDakAdmin(req),
        });
      } catch (err) {
        return sendApiError(
          res,
          400,
          "DAK_REGISTER_DATES",
          err instanceof Error ? err.message : "Invalid date criteria",
        );
      }

      if (format === "json") return res.json(payload);

      const stamp =
        mode === "date"
          ? payload.fromDate
          : `${payload.fromDate}_to_${payload.toDate}`;

      if (format === "xlsx" || format === "excel") {
        const XLSX = await import("xlsx");
        const aoa = buildDakInwardRegisterAoa(payload);
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = [{ wch: 16 }, { wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 40 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, "Inward Register");
        const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="Inward_Register_${stamp}.xlsx"`);
        return res.send(Buffer.from(buf));
      }

      if (format === "pdf") {
        const buffer = await generateDakInwardRegisterPdf(payload);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="Inward_Register_${stamp}.pdf"`);
        return res.send(buffer);
      }

      return sendApiError(res, 400, "FORMAT_INVALID", "format must be json, pdf, or xlsx");
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to generate inward register report");
    }
  });

  /**
   * M-09: group inward rows by normalised subject (trim + case-insensitive) for subject-file style navigation.
   * Same yard scope as GET /inward. Optional ?yardId=
   */
  app.get("/api/ioms/dak/inward/subject-summary", async (req, res) => {
    try {
      const yardId = req.query.yardId as string | undefined;
      const conditions = [];
      const locScope = dakLocationListCondition(req, dakInward.yardId, yardId);
      if (locScope) conditions.push(locScope);
      const base = db.select({ subject: dakInward.subject }).from(dakInward);
      const rows = conditions.length > 0 ? await base.where(and(...conditions)) : await base;
      const map = new Map<string, { sampleSubject: string; count: number }>();
      for (const r of rows) {
        const sub = (r.subject ?? "").trim();
        if (!sub) continue;
        const key = sub.toLowerCase();
        const cur = map.get(key);
        if (!cur) map.set(key, { sampleSubject: sub, count: 1 });
        else cur.count += 1;
      }
      const groups = Array.from(map.values())
        .map((v) => ({
          sampleSubject: v.sampleSubject,
          count: v.count,
        }))
        .sort((a, b) => b.count - a.count || a.sampleSubject.localeCompare(b.sampleSubject));
      res.json({ groups });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch dak subject summary");
    }
  });

  /** M-09: inward items with deadline on or before today, not Closed (SLA-style). */
  app.get("/api/ioms/dak/inward/sla-overdue", async (req, res) => {
    try {
      const asOf = todayUtcYmd();
      const conditions = [
        isNotNull(dakInward.deadline),
        lte(dakInward.deadline, asOf),
        ne(dakInward.status, "Closed"),
      ];
      const locScope = dakLocationListCondition(req, dakInward.yardId);
      if (locScope) conditions.push(locScope);
      const rows = await db
        .select()
        .from(dakInward)
        .where(and(...conditions))
        .orderBy(desc(dakInward.deadline));
      res.json({ asOf, count: rows.length, rows });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch Dak SLA overdue list");
    }
  });

  /** M-09: upload scans for inward dak (M-09:Update). */
  app.post("/api/ioms/dak/inward/:id/attachments", multerDakAttachments, async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const [existing] = await db.select().from(dakInward).where(eq(dakInward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_REQUIRED", "Choose one or more files (field name: files).");
      }
      const prev = Array.isArray(existing.attachments) ? [...existing.attachments] : [];
      if (prev.length >= MAX_DAK_ATTACHMENTS) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_LIMIT", `At most ${MAX_DAK_ATTACHMENTS} files per inward record.`);
      }
      const room = MAX_DAK_ATTACHMENTS - prev.length;
      const take = files.slice(0, room);
      const added: string[] = [];
      for (const file of take) {
        const ext = extFromVoucherAttachmentMime(file.mimetype);
        if (!ext) continue;
        const stored = `${nanoid(16)}${ext}`;
        await writeDakAttachmentBuffer("inward", id, stored, file.buffer);
        added.push(stored);
      }
      if (!added.length) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_REQUIRED", "No valid files were saved.");
      }
      const nextDocs = [...prev, ...added];
      await db.update(dakInward).set({ attachments: nextDocs }).where(eq(dakInward.id, id));
      const [row] = await db.select().from(dakInward).where(eq(dakInward.id, id));
      writeAuditLog(req, {
        module: "Dak",
        action: "UploadInwardAttachments",
        recordId: id,
        beforeValue: { attachments: prev },
        afterValue: { attachments: nextDocs },
      }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to upload dak inward attachments");
    }
  });

  app.get("/api/ioms/dak/inward/:id/files/:fileName", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const fileName = routeParamString(req.params.fileName);
      if (!isAllowedVoucherAttachmentFileName(fileName)) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_NAME_INVALID", "Invalid file name");
      }
      const [existing] = await db.select().from(dakInward).where(eq(dakInward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      const docs = Array.isArray(existing.attachments) ? existing.attachments : [];
      if (!docs.includes(fileName)) {
        return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File not found for this inward");
      }
      const buf = await readDakAttachmentBuffer("inward", id, fileName);
      if (!buf?.length) return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File missing on server");
      res.setHeader("Content-Type", contentTypeForVoucherAttachment(fileName));
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(buf);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to read dak inward attachment");
    }
  });

  app.delete("/api/ioms/dak/inward/:id/files/:fileName", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const fileName = routeParamString(req.params.fileName);
      if (!isAllowedVoucherAttachmentFileName(fileName)) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_NAME_INVALID", "Invalid file name");
      }
      const [existing] = await db.select().from(dakInward).where(eq(dakInward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      const prev = Array.isArray(existing.attachments) ? [...existing.attachments] : [];
      if (!prev.includes(fileName)) {
        return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File not found for this inward");
      }
      const nextDocs = prev.filter((n) => n !== fileName);
      await unlinkDakAttachmentIfExists("inward", id, fileName);
      await db.update(dakInward).set({ attachments: nextDocs.length ? nextDocs : null }).where(eq(dakInward.id, id));
      const [row] = await db.select().from(dakInward).where(eq(dakInward.id, id));
      writeAuditLog(req, {
        module: "Dak",
        action: "DeleteInwardAttachment",
        recordId: id,
        beforeValue: { attachments: prev },
        afterValue: { attachments: row?.attachments ?? null },
      }).catch((e) => console.error("Audit log failed:", e));
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to delete dak inward attachment");
    }
  });

  app.get("/api/ioms/dak/inward/:id", async (req, res) => {
    try {
      const inwardId = routeParamString(req.params.id);
      const [row] = await db.select().from(dakInward).where(eq(dakInward.id, inwardId)).limit(1);
      if (!row) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, row.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch inward");
    }
  });

  app.post("/api/ioms/dak/inward", async (req, res) => {
    try {
      const body = req.body;
      const resolved = resolveDakLocationYardId(req, body.yardId);
      if (!resolved.ok) return sendApiError(res, resolved.status, resolved.code, resolved.message);
      const yardId = resolved.yardId;
      const receivedDateRaw = String(body.receivedDate ?? "").trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
      const manualDiary = body.diaryNo != null ? String(body.diaryNo).trim() : "";
      let diaryNo: string | null = manualDiary || null;
      if (!diaryNo) {
        // SRS v3 prefers "Tapal" format, but field remains diaryNo for compatibility.
        diaryNo = await generateNextTapalRef({ kind: "IN", yardId, date: receivedDateRaw });
      }
      const id = nanoid();
      const fromLocationId =
        body.fromLocationId != null && String(body.fromLocationId).trim()
          ? String(body.fromLocationId).trim()
          : null;
      await db.insert(dakInward).values({
        id,
        yardId,
        receivedDate: receivedDateRaw,
        fromParty: String(body.fromParty ?? ""),
        subject: String(body.subject ?? ""),
        modeOfReceipt: String(body.modeOfReceipt ?? "Hand"),
        status: String(body.status ?? "Pending"),
        fromAddress: body.fromAddress ? String(body.fromAddress) : null,
        fromLocationId,
        receivedBy: body.receivedBy ? String(body.receivedBy) : null,
        assignedTo: body.assignedTo ? String(body.assignedTo) : null,
        deadline: body.deadline ? String(body.deadline) : null,
        fileRef: body.fileRef ? String(body.fileRef) : null,
        attachments: null,
        diaryNo,
        createdAt: now(),
      });
      const [row] = await db.select().from(dakInward).where(eq(dakInward.id, id));
      if (row) writeAuditLog(req, { module: "Dak", action: "Create", recordId: id, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e: unknown) {
      console.error(e);
      const code = e && typeof e === "object" && "code" in e ? String((e as { code?: string }).code) : "";
      if (code === "23505") {
        return sendApiError(res, 409, "DAK_DIARY_NO_DUPLICATE", "Diary number already exists; leave blank for auto or choose another.");
      }
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to create inward");
    }
  });

  app.put("/api/ioms/dak/inward/:id", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const [existing] = await db.select().from(dakInward).where(eq(dakInward.id, id));
      if (!existing) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      const body = req.body;
      const resolved = resolveDakLocationYardId(req, body.yardId !== undefined ? body.yardId : existing.yardId, {
        existingYardId: existing.yardId,
      });
      if (!resolved.ok) return sendApiError(res, resolved.status, resolved.code, resolved.message);
      const updates: Record<string, unknown> = { yardId: resolved.yardId };
      [
        "diaryNo",
        "receivedDate",
        "fromParty",
        "fromAddress",
        "fromLocationId",
        "subject",
        "modeOfReceipt",
        "receivedBy",
        "assignedTo",
        "deadline",
        "fileRef",
        "status",
      ].forEach((k) => {
        if (body[k] === undefined) return;
        updates[k] = body[k] == null || body[k] === "" ? null : String(body[k]);
      });
      await db.update(dakInward).set(updates as Record<string, string | null>).where(eq(dakInward.id, id));
      const [row] = await db.select().from(dakInward).where(eq(dakInward.id, id));
      if (!row) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Not found");
      writeAuditLog(req, { module: "Dak", action: "Update", recordId: id, beforeValue: existing, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to update inward");
    }
  });

  app.get("/api/ioms/dak/inward/:inwardId/actions", async (req, res) => {
    try {
      const inwardIdParam = routeParamString(req.params.inwardId);
      const [inward] = await db.select().from(dakInward).where(eq(dakInward.id, inwardIdParam)).limit(1);
      if (!inward) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, inward.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      const list = await db
        .select()
        .from(dakActionLog)
        .where(eq(dakActionLog.inwardId, inwardIdParam))
        .orderBy(desc(dakActionLog.actionDate));
      res.json(list);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch action log");
    }
  });

  app.post("/api/ioms/dak/actions", async (req, res) => {
    try {
      const body = req.body;
      const inwardId = String(body.inwardId ?? "");
      const [inward] = await db.select().from(dakInward).where(eq(dakInward.id, inwardId)).limit(1);
      if (!inward) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, inward.yardId)) return sendApiError(res, 403, "DAK_INWARD_YARD_ACCESS_DENIED", "You do not have access to this inward's yard");
      const id = nanoid();
      await db.insert(dakActionLog).values({
        id,
        inwardId,
        actionBy: String(body.actionBy ?? ""),
        actionDate: body.actionDate ? String(body.actionDate) : now(),
        actionNote: body.actionNote ? String(body.actionNote) : null,
        statusAfter: body.statusAfter ? String(body.statusAfter) : null,
      });
      const [row] = await db.select().from(dakActionLog).where(eq(dakActionLog.id, id));
      if (row) writeAuditLog(req, { module: "Dak", action: "Create", recordId: id, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to create action");
    }
  });

  app.get("/api/ioms/dak/outward", async (req, res) => {
    try {
      const yardId = req.query.yardId as string | undefined;
      const conditions = [];
      const locScope = dakLocationListCondition(req, dakOutward.yardId, yardId);
      if (locScope) conditions.push(locScope);
      const base = db.select().from(dakOutward).orderBy(desc(dakOutward.despatchDate));
      const list = conditions.length > 0 ? await base.where(and(...conditions)) : await base;
      res.json(list);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch outward dak");
    }
  });

  /**
   * Outward Register report (print/paste): Outward No., Date, To, Address, Subject, Mode.
   * Excludes Inward Ref. format=json|xlsx|pdf. Date filter: mode=date|range.
   */
  app.get("/api/ioms/dak/outward/register-report", async (req, res) => {
    try {
      const modeRaw = String(req.query.mode ?? "date").trim().toLowerCase();
      const mode = modeRaw === "range" ? "range" : "date";
      const format = String(req.query.format ?? "json").trim().toLowerCase();
      const filterYardId = req.query.yardId != null ? String(req.query.yardId) : undefined;
      const {
        buildDakOutwardRegisterReport,
        buildDakOutwardRegisterAoa,
        generateDakOutwardRegisterPdf,
      } = await import("./dak-outward-register-report");

      let payload;
      try {
        payload = await buildDakOutwardRegisterReport({
          mode,
          date: req.query.date != null ? String(req.query.date) : undefined,
          fromDate: req.query.fromDate != null ? String(req.query.fromDate) : undefined,
          toDate: req.query.toDate != null ? String(req.query.toDate) : undefined,
          subject: req.query.subject != null ? String(req.query.subject) : undefined,
          // Only Admin may choose another Dispatching Location. Others stay on Active Login Location.
          yardId: isDakAdmin(req) ? filterYardId : undefined,
          scopedLocationIds: isDakAdmin(req) ? undefined : getDakScopedIds(req),
          adminUnrestricted: isDakAdmin(req),
        });
      } catch (err) {
        return sendApiError(
          res,
          400,
          "DAK_REGISTER_DATES",
          err instanceof Error ? err.message : "Invalid date criteria",
        );
      }

      if (format === "json") return res.json(payload);

      const stamp =
        mode === "date"
          ? payload.fromDate
          : `${payload.fromDate}_to_${payload.toDate}`;

      if (format === "xlsx" || format === "excel") {
        const XLSX = await import("xlsx");
        const aoa = buildDakOutwardRegisterAoa(payload);
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = [{ wch: 16 }, { wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 40 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, "Outward Register");
        const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="Outward_Register_${stamp}.xlsx"`);
        return res.send(Buffer.from(buf));
      }

      if (format === "pdf") {
        const buffer = await generateDakOutwardRegisterPdf(payload);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="Outward_Register_${stamp}.pdf"`);
        return res.send(buffer);
      }

      return sendApiError(res, 400, "FORMAT_INVALID", "format must be json, pdf, or xlsx");
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to generate outward register report");
    }
  });

  app.post("/api/ioms/dak/outward", async (req, res) => {
    try {
      const body = req.body;
      const resolved = resolveDakLocationYardId(req, body.yardId);
      if (!resolved.ok) return sendApiError(res, resolved.status, resolved.code, resolved.message);
      const yardId = resolved.yardId;
      const despatchDateRaw = String(body.despatchDate ?? "").trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
      const manualDespatch = body.despatchNo != null ? String(body.despatchNo).trim() : "";
      const despatchNo = manualDespatch || (await generateNextTapalRef({ kind: "OUT", yardId, date: despatchDateRaw }));
      const { parseDakRecipients, joinRecipientNames, joinRecipientAddresses } = await import("@shared/dak-recipients");
      const toRecipients = parseDakRecipients(body.toRecipients ?? body.toRecipientsJson);
      const copyTo = parseDakRecipients(body.copyTo ?? body.copyToJson);
      const toParty =
        joinRecipientNames(toRecipients) ||
        String(body.toParty ?? "").trim();
      if (!toParty) {
        return sendApiError(res, 400, "DAK_TO_REQUIRED", "At least one To recipient name is required");
      }
      const toAddress =
        joinRecipientAddresses(toRecipients) ||
        (body.toAddress ? String(body.toAddress) : null);
      const id = nanoid();
      await db.insert(dakOutward).values({
        id,
        yardId,
        despatchDate: despatchDateRaw,
        toParty,
        subject: String(body.subject ?? ""),
        modeOfDespatch: String(body.modeOfDespatch ?? "Post"),
        toAddress: toAddress || null,
        toRecipientsJson: toRecipients.length ? toRecipients : null,
        copyToJson: copyTo.length ? copyTo : null,
        inwardRefId: body.inwardRefId ? String(body.inwardRefId) : null,
        fileRef: body.fileRef ? String(body.fileRef) : null,
        attachments: null,
        despatchedBy: body.despatchedBy ? String(body.despatchedBy) : null,
        despatchNo,
        createdAt: now(),
      });
      const [row] = await db.select().from(dakOutward).where(eq(dakOutward.id, id));
      if (row) writeAuditLog(req, { module: "Dak", action: "Create", recordId: id, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to create outward");
    }
  });

  app.get("/api/ioms/dak/outward/:id", async (req, res) => {
    try {
      const outwardId = routeParamString(req.params.id);
      const [row] = await db.select().from(dakOutward).where(eq(dakOutward.id, outwardId)).limit(1);
      if (!row) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      if (!dakYardInScope(req, row.yardId)) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch outward");
    }
  });

  app.put("/api/ioms/dak/outward/:id", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const [existing] = await db.select().from(dakOutward).where(eq(dakOutward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      const body = req.body ?? {};
      const resolved = resolveDakLocationYardId(req, body.yardId !== undefined ? body.yardId : existing.yardId, {
        existingYardId: existing.yardId,
      });
      if (!resolved.ok) return sendApiError(res, resolved.status, resolved.code, resolved.message);
      const { parseDakRecipients, joinRecipientNames, joinRecipientAddresses } = await import("@shared/dak-recipients");
      const updates: Record<string, unknown> = { yardId: resolved.yardId };
      if (body.despatchDate !== undefined) {
        updates.despatchDate = String(body.despatchDate ?? "").trim().slice(0, 10) || existing.despatchDate;
      }
      if (body.despatchNo !== undefined) {
        const dn = body.despatchNo == null ? null : String(body.despatchNo).trim();
        updates.despatchNo = dn || null;
      }
      if (body.subject !== undefined) updates.subject = String(body.subject ?? "");
      if (body.modeOfDespatch !== undefined) updates.modeOfDespatch = String(body.modeOfDespatch ?? "Post");
      if (body.fileRef !== undefined) updates.fileRef = body.fileRef ? String(body.fileRef) : null;
      if (body.despatchedBy !== undefined) updates.despatchedBy = body.despatchedBy ? String(body.despatchedBy) : null;
      if (body.inwardRefId !== undefined) updates.inwardRefId = body.inwardRefId ? String(body.inwardRefId) : null;

      if (body.toRecipients !== undefined || body.toRecipientsJson !== undefined) {
        const toRecipients = parseDakRecipients(body.toRecipients ?? body.toRecipientsJson);
        const toParty = joinRecipientNames(toRecipients) || String(body.toParty ?? "").trim();
        if (!toParty) {
          return sendApiError(res, 400, "DAK_TO_REQUIRED", "At least one To recipient name is required");
        }
        updates.toParty = toParty;
        updates.toAddress = joinRecipientAddresses(toRecipients) || null;
        updates.toRecipientsJson = toRecipients.length ? toRecipients : null;
      } else if (body.toParty !== undefined) {
        updates.toParty = String(body.toParty ?? "");
        if (body.toAddress !== undefined) updates.toAddress = body.toAddress ? String(body.toAddress) : null;
      }

      if (body.copyTo !== undefined || body.copyToJson !== undefined) {
        const copyTo = parseDakRecipients(body.copyTo ?? body.copyToJson);
        updates.copyToJson = copyTo.length ? copyTo : null;
      }

      await db
        .update(dakOutward)
        .set(updates as Partial<typeof dakOutward.$inferInsert>)
        .where(eq(dakOutward.id, id));
      const [row] = await db.select().from(dakOutward).where(eq(dakOutward.id, id)).limit(1);
      if (!row) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Not found");
      writeAuditLog(req, { module: "Dak", action: "Update", recordId: id, beforeValue: existing, afterValue: row }).catch((e) =>
        console.error("Audit log failed:", e),
      );
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to update outward");
    }
  });

  app.post("/api/ioms/dak/outward/:id/attachments", multerDakAttachments, async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const [existing] = await db.select().from(dakOutward).where(eq(dakOutward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_REQUIRED", "Choose one or more files (field name: files).");
      }
      const prev = Array.isArray(existing.attachments) ? [...existing.attachments] : [];
      if (prev.length >= MAX_DAK_ATTACHMENTS) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_LIMIT", `At most ${MAX_DAK_ATTACHMENTS} files per outward record.`);
      }
      const room = MAX_DAK_ATTACHMENTS - prev.length;
      const take = files.slice(0, room);
      const added: string[] = [];
      for (const file of take) {
        const ext = extFromVoucherAttachmentMime(file.mimetype);
        if (!ext) continue;
        const stored = `${nanoid(16)}${ext}`;
        await writeDakAttachmentBuffer("outward", id, stored, file.buffer);
        added.push(stored);
      }
      if (!added.length) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_REQUIRED", "No valid files were saved.");
      }
      const nextDocs = [...prev, ...added];
      await db.update(dakOutward).set({ attachments: nextDocs }).where(eq(dakOutward.id, id));
      const [row] = await db.select().from(dakOutward).where(eq(dakOutward.id, id));
      writeAuditLog(req, {
        module: "Dak",
        action: "UploadOutwardAttachments",
        recordId: id,
        beforeValue: { attachments: prev },
        afterValue: { attachments: nextDocs },
      }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to upload dak outward attachments");
    }
  });

  app.get("/api/ioms/dak/outward/:id/files/:fileName", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const fileName = routeParamString(req.params.fileName);
      if (!isAllowedVoucherAttachmentFileName(fileName)) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_NAME_INVALID", "Invalid file name");
      }
      const [existing] = await db.select().from(dakOutward).where(eq(dakOutward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      const docs = Array.isArray(existing.attachments) ? existing.attachments : [];
      if (!docs.includes(fileName)) {
        return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File not found for this outward");
      }
      const buf = await readDakAttachmentBuffer("outward", id, fileName);
      if (!buf?.length) return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File missing on server");
      res.setHeader("Content-Type", contentTypeForVoucherAttachment(fileName));
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(buf);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to read dak outward attachment");
    }
  });

  app.delete("/api/ioms/dak/outward/:id/files/:fileName", async (req, res) => {
    try {
      const id = routeParamString(req.params.id);
      const fileName = routeParamString(req.params.fileName);
      if (!isAllowedVoucherAttachmentFileName(fileName)) {
        return sendApiError(res, 400, "DAK_ATTACHMENT_NAME_INVALID", "Invalid file name");
      }
      const [existing] = await db.select().from(dakOutward).where(eq(dakOutward.id, id)).limit(1);
      if (!existing) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      if (!dakYardInScope(req, existing.yardId)) return sendApiError(res, 404, "DAK_OUTWARD_NOT_FOUND", "Outward not found");
      const prev = Array.isArray(existing.attachments) ? [...existing.attachments] : [];
      if (!prev.includes(fileName)) {
        return sendApiError(res, 404, "DAK_ATTACHMENT_NOT_FOUND", "File not found for this outward");
      }
      const nextDocs = prev.filter((n) => n !== fileName);
      await unlinkDakAttachmentIfExists("outward", id, fileName);
      await db.update(dakOutward).set({ attachments: nextDocs.length ? nextDocs : null }).where(eq(dakOutward.id, id));
      const [row] = await db.select().from(dakOutward).where(eq(dakOutward.id, id));
      writeAuditLog(req, {
        module: "Dak",
        action: "DeleteOutwardAttachment",
        recordId: id,
        beforeValue: { attachments: prev },
        afterValue: { attachments: row?.attachments ?? null },
      }).catch((e) => console.error("Audit log failed:", e));
      res.json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to delete dak outward attachment");
    }
  });

  app.get("/api/ioms/dak/escalations", async (req, res) => {
    try {
      const inwardId = req.query.inwardId as string | undefined;
      let list = await db.select().from(dakEscalations).orderBy(desc(dakEscalations.escalatedAt));
      if (inwardId) {
        const [inward] = await db.select().from(dakInward).where(eq(dakInward.id, inwardId)).limit(1);
        if (!inward || !dakYardInScope(req, inward.yardId)) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
        list = list.filter((r) => r.inwardId === inwardId);
      } else {
        const inwards = await db.select({ id: dakInward.id, yardId: dakInward.yardId }).from(dakInward);
        const allowedIds = new Set(
          inwards.filter((i) => dakYardInScope(req, i.yardId)).map((i) => i.id)
        );
        list = list.filter((r) => allowedIds.has(r.inwardId));
      }
      res.json(list);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch escalations");
    }
  });

  app.post("/api/ioms/dak/escalations", async (req, res) => {
    try {
      const body = req.body;
      const inwardId = String(body.inwardId ?? "");
      const [inward] = await db.select().from(dakInward).where(eq(dakInward.id, inwardId)).limit(1);
      if (!inward) return sendApiError(res, 404, "DAK_INWARD_NOT_FOUND", "Inward not found");
      if (!dakYardInScope(req, inward.yardId)) return sendApiError(res, 403, "DAK_INWARD_YARD_ACCESS_DENIED", "You do not have access to this inward's yard");
      const id = nanoid();
      await db.insert(dakEscalations).values({
        id,
        inwardId,
        escalatedTo: String(body.escalatedTo ?? ""),
        escalatedAt: body.escalatedAt ? String(body.escalatedAt) : now(),
        escalationReason: body.escalationReason ? String(body.escalationReason) : null,
        resolvedAt: body.resolvedAt ? String(body.resolvedAt) : null,
      });
      const [row] = await db.select().from(dakEscalations).where(eq(dakEscalations.id, id));
      if (row) writeAuditLog(req, { module: "Dak", action: "Create", recordId: id, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to create escalation");
    }
  });
}
