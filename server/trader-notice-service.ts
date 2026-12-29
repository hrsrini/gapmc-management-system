import type { Request } from "express";
import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "./db";
import {
  traderLicences,
  traderNoticeBatches,
  traderNoticeTemplates,
  traderNotices,
  users,
  yards,
} from "@shared/db-schema";
import {
  defaultBatchDates,
  formatNoticeDate,
  istMonth,
  istTodayYmd,
  marketYearForDate,
  normalizeLicenceClass,
  noticeFileName,
  scheduleWarning,
  stripLeadingMs,
  type TraderNoticeBatchDates,
  type TraderNoticeType,
} from "@shared/trader-notice";
import { getUploadBlobStore } from "./object-storage";
import { getMergedSystemConfig } from "./system-config";
import { loadActiveLeaveOrderSignature } from "./leave-signature-storage";
import {
  licenceAccessibleViaMappings,
  traderLicenceIdsWithActiveMappingInYards,
} from "./trader-licence-location-mappings";
import {
  buildDefaultNoticeDocx,
  builtInNoticeTitle,
  defaultMapping,
  detectDocxPlaceholders,
  extractDocxParagraphs,
  mappingComplete,
  populateNoticeDocx,
  readDocxPageSize,
  validateTemplatePlaceholders,
} from "./trader-notice-docx";
import { createNoticePdfConverter, type NoticePdfConverter } from "./trader-notice-convert";
import { renderNoticePdfFromDocx, validateLegalSinglePagePdf } from "./trader-notice-pdf";
import { readZip, zipStore } from "./trader-notice-zip";

export const NOTICE_SOURCE_FIELDS = [
  { key: "TRADER_NAME", label: "Trader Name" },
  { key: "FIRM_NAME", label: "Firm Name" },
  { key: "TRADER_ADDRESS", label: "Business Address" },
  { key: "CONTACT_NUMBER", label: "Contact Number" },
  { key: "LOCATION", label: "Primary Location" },
  { key: "LICENSE_NO", label: "Licence Number" },
  { key: "LICENSE_CLASS", label: "Licence Class" },
  { key: "TRADER_STATUS", label: "Trader Status" },
  { key: "EMAIL_ADDRESS", label: "Email Address" },
  { key: "CURRENT_MARKET_YEAR", label: "Current Market Year" },
  { key: "RENEWAL_MARKET_YEAR", label: "Renewal Market Year" },
  { key: "NOTICE_DATE", label: "Notice Date" },
  { key: "START_DATE", label: "Renewal Start Date" },
  { key: "LAST_DATE", label: "Last Date for Renewal" },
  { key: "DUES_UPTO", label: "Dues up to" },
  { key: "LATE_MONTH", label: "Late Renewal Month" },
  { key: "LATE_FEE_DATE_1", label: "Late Fee Date 1" },
  { key: "LATE_FEE_DATE_2", label: "Late Fee Date 2" },
  { key: "LATE_END_DATE", label: "Late Fee End Date" },
  { key: "NOTICE_YEAR", label: "Notice Year" },
  { key: "SECRETARY_NAME", label: "Secretary Name" },
  { key: "SECRETARY_SIGNATURE", label: "Secretary Signature" },
] as const;

type LicenceRow = typeof traderLicences.$inferSelect;

function nowIso(): string {
  return new Date().toISOString();
}

function adminOrBypass(req: Request): boolean {
  if (req.user?.roles.some((r) => r.tier === "ADMIN")) return true;
  if (req.headOfficeCentralBypass) return true;
  if (req.checkPostLicenceBypass) return true;
  return false;
}

export function isNoticeAdmin(req: Request): boolean {
  return Boolean(req.user?.roles.some((r) => r.tier === "ADMIN") || req.user?.isAdmin);
}

function parseType(value: unknown): TraderNoticeType {
  const v = String(value ?? "").toUpperCase();
  if (v === "LATE_RENEWAL" || v === "LATE") return "LATE_RENEWAL";
  return "RENEWAL";
}

function renewedForMarketYear(lic: { validTo: string | null }, renewalStart: string): boolean {
  const validTo = String(lic.validTo ?? "").slice(0, 10);
  return Boolean(validTo && validTo >= renewalStart);
}

async function linkedLicences(lic: LicenceRow): Promise<LicenceRow[]> {
  const ids = [lic.parentLicenceId, lic.linkedOldLicenceId, lic.supersededByLicenceId].filter(
    (id): id is string => Boolean(id),
  );
  const extra: LicenceRow[] = [];
  if (ids.length > 0) {
    extra.push(...(await db.select().from(traderLicences).where(inArray(traderLicences.id, ids))));
  }
  const reverse = await db
    .select()
    .from(traderLicences)
    .where(
      or(
        eq(traderLicences.parentLicenceId, lic.id),
        eq(traderLicences.linkedOldLicenceId, lic.id),
        eq(traderLicences.supersededByLicenceId, lic.id),
      ),
    );
  extra.push(...reverse);
  const seen = new Set<string>([lic.id]);
  return extra.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

export async function licenceRenewedForYear(lic: LicenceRow, renewalStart: string): Promise<boolean> {
  if (renewedForMarketYear(lic, renewalStart)) return true;
  const linked = await linkedLicences(lic);
  return linked.some((row) => renewedForMarketYear(row, renewalStart));
}

async function yardNameMap(): Promise<Map<string, string>> {
  const rows = await db.select({ id: yards.id, name: yards.name }).from(yards);
  return new Map(rows.map((r) => [r.id, r.name]));
}

function traderDisplayName(lic: LicenceRow): string {
  return String(lic.firmName || lic.contactName || "").trim();
}

function licenceClass(lic: LicenceRow): string {
  return normalizeLicenceClass(String(lic.lmLicenseClass ?? "").trim());
}

async function canAccessLicence(req: Request, lic: { id: string; yardId: string }): Promise<boolean> {
  if (adminOrBypass(req)) return true;
  return licenceAccessibleViaMappings(req, lic.id, lic.yardId);
}

function licenceEligibleForNotice(lic: LicenceRow): string | null {
  if (lic.licenceType !== "Associated") return "Only trader licences can receive renewal notices.";
  if (!String(lic.licenceNo ?? "").trim()) return "Licence number is missing.";
  if (lic.supersededByLicenceId) return "This licence has been replaced by a new licence number.";
  if (lic.isBlocked) return "This licence is blocked.";
  if (lic.status !== "Active" && lic.status !== "Expired") {
    return "Only Active or Expired licences can receive renewal notices.";
  }
  return null;
}

const DEFAULT_TEMPLATE_FILE: Record<TraderNoticeType, string> = {
  RENEWAL: "Renewal_Notice_template.docx",
  LATE_RENEWAL: "Late_Renewal_Notice_template.docx",
};

/** Replace the built-in template when it is still the earlier Times New Roman layout. */
async function upgradeBuiltInNoticeTemplate(noticeType: TraderNoticeType, userId?: string | null): Promise<void> {
  const [active] = await db
    .select()
    .from(traderNoticeTemplates)
    .where(and(eq(traderNoticeTemplates.noticeType, noticeType), eq(traderNoticeTemplates.status, "Active")))
    .limit(1);
  if (!active || active.fileName !== DEFAULT_TEMPLATE_FILE[noticeType]) return;
  const current = await getUploadBlobStore().get(active.blobKey);
  if (!current) return;
  const title = builtInNoticeTitle(noticeType);
  const paragraphs = extractDocxParagraphs(current).map((p) => p.trim());
  const xml = readZip(current).get("word/document.xml")?.toString("utf8") ?? "";
  if (paragraphs.includes(title) && xml.includes('w:ascii="Calibri"')) return;
  // Only replace the earlier built-in layout. A differently named or restyled upload is left alone.
  if (!xml.includes("Times New Roman") && !xml.includes("TimesNewRoman")) return;

  const docx = buildDefaultNoticeDocx(noticeType);
  const placeholders = detectDocxPlaceholders(docx);
  const existing = await db
    .select({ version: traderNoticeTemplates.version })
    .from(traderNoticeTemplates)
    .where(eq(traderNoticeTemplates.noticeType, noticeType))
    .orderBy(desc(traderNoticeTemplates.version))
    .limit(1);
  const version = (existing[0]?.version ?? 0) + 1;
  const id = nanoid();
  const blobKey = `trader-notices/templates/${noticeType.toLowerCase()}-v${version}-${id}.docx`;
  await getUploadBlobStore().put(
    blobKey,
    docx,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  const ts = nowIso();
  await db.insert(traderNoticeTemplates).values({
    id,
    noticeType,
    version,
    fileName: DEFAULT_TEMPLATE_FILE[noticeType],
    blobKey,
    placeholdersJson: JSON.stringify(placeholders),
    mappingJson: active.mappingJson || JSON.stringify(defaultMapping()),
    status: "Draft",
    uploadedBy: userId ?? null,
    uploadedAt: ts,
    activatedBy: null,
    activatedAt: null,
  });
  await db
    .update(traderNoticeTemplates)
    .set({ status: "Superseded" })
    .where(eq(traderNoticeTemplates.id, active.id));
  await db
    .update(traderNoticeTemplates)
    .set({ status: "Active", activatedBy: userId ?? null, activatedAt: ts })
    .where(eq(traderNoticeTemplates.id, id));
}

export async function ensureDefaultTemplates(userId?: string | null): Promise<void> {
  for (const noticeType of ["RENEWAL", "LATE_RENEWAL"] as TraderNoticeType[]) {
    const [active] = await db
      .select({ id: traderNoticeTemplates.id })
      .from(traderNoticeTemplates)
      .where(and(eq(traderNoticeTemplates.noticeType, noticeType), eq(traderNoticeTemplates.status, "Active")))
      .limit(1);
    if (active) {
      await upgradeBuiltInNoticeTemplate(noticeType, userId);
      continue;
    }
    const docx = buildDefaultNoticeDocx(noticeType);
    const placeholders = detectDocxPlaceholders(docx);
    const id = nanoid();
    const blobKey = `trader-notices/templates/${noticeType.toLowerCase()}-v1-${id}.docx`;
    await getUploadBlobStore().put(
      blobKey,
      docx,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const ts = nowIso();
    await db.insert(traderNoticeTemplates).values({
      id,
      noticeType,
      version: 1,
      fileName: noticeType === "RENEWAL" ? "Renewal_Notice_template.docx" : "Late_Renewal_Notice_template.docx",
      blobKey,
      placeholdersJson: JSON.stringify(placeholders),
      mappingJson: JSON.stringify(defaultMapping()),
      status: "Active",
      uploadedBy: userId ?? null,
      uploadedAt: ts,
      activatedBy: userId ?? null,
      activatedAt: ts,
    });
  }
}

export async function getActiveTemplate(noticeType: TraderNoticeType) {
  await ensureDefaultTemplates();
  const [row] = await db
    .select()
    .from(traderNoticeTemplates)
    .where(and(eq(traderNoticeTemplates.noticeType, noticeType), eq(traderNoticeTemplates.status, "Active")))
    .limit(1);
  return row ?? null;
}

async function loadTemplateDocx(blobKey: string): Promise<Buffer> {
  const buf = await getUploadBlobStore().get(blobKey);
  if (!buf) throw new Error("The active Word template could not be loaded.");
  return buf;
}

export async function secretaryContext(): Promise<{
  name: string;
  hasName: boolean;
  hasSignature: boolean;
  signature: { buffer: Buffer; mime: string } | null;
  warning: string | null;
}> {
  const cfg = await getMergedSystemConfig();
  const name = String(cfg.leave_order_signatory_name ?? "").trim();
  const loaded = await loadActiveLeaveOrderSignature();
  const signature = loaded
    ? { buffer: loaded.buffer, mime: loaded.key.endsWith(".png") ? "image/png" : "image/jpeg" }
    : null;
  const missing: string[] = [];
  if (!name) missing.push("Secretary name");
  if (!signature) missing.push("Secretary signature");
  return {
    name: name || "Secretary",
    hasName: Boolean(name),
    hasSignature: Boolean(signature),
    signature,
    warning: missing.length
      ? `${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not configured on the Leave Order signature page. Notices can still be generated.`
      : null,
  };
}

export async function noticeContext() {
  const today = istTodayYmd();
  const my = marketYearForDate(today);
  const dates = defaultBatchDates(today);
  const secretary = await secretaryContext();
  return {
    today,
    month: istMonth(),
    currentMarketYear: my.currentMarketYear,
    renewalMarketYear: my.renewalMarketYear,
    dates,
    renewalWarning: scheduleWarning("RENEWAL", istMonth()),
    lateWarning: scheduleWarning("LATE_RENEWAL", istMonth()),
    secretaryWarning: secretary.warning,
    secretaryName: secretary.name,
    hasSecretarySignature: secretary.hasSignature,
  };
}

export async function listEligibleTraders(req: Request, query: {
  noticeType: TraderNoticeType;
  locationId?: string;
  statusFilter: string;
  q?: string;
}) {
  const today = istTodayYmd();
  const my = marketYearForDate(today);
  const scopedIds = req.scopedLocationIds ?? [];
  const conditions = [
    eq(traderLicences.licenceType, "Associated"),
    isNotNull(traderLicences.licenceNo),
    isNull(traderLicences.supersededByLicenceId),
    or(eq(traderLicences.status, "Active"), eq(traderLicences.status, "Expired")),
    or(eq(traderLicences.isBlocked, false), isNull(traderLicences.isBlocked)),
  ];
  if (query.statusFilter === "Active") conditions.push(eq(traderLicences.status, "Active"));
  if (query.statusFilter === "Expired") conditions.push(eq(traderLicences.status, "Expired"));

  const locationId = String(query.locationId ?? "").trim();
  const allLocations = !locationId || locationId === "ALL";
  if (!adminOrBypass(req) && scopedIds.length > 0 && allLocations) {
    const mappedIds = await traderLicenceIdsWithActiveMappingInYards(scopedIds);
    conditions.push(
      mappedIds.length > 0
        ? or(inArray(traderLicences.id, mappedIds), inArray(traderLicences.yardId, scopedIds))!
        : inArray(traderLicences.yardId, scopedIds),
    );
  }
  if (!allLocations) {
    if (!adminOrBypass(req) && scopedIds.length > 0 && !scopedIds.includes(locationId)) {
      conditions.push(sql`false`);
    } else {
      const mappedToYard = await traderLicenceIdsWithActiveMappingInYards([locationId]);
      conditions.push(
        mappedToYard.length > 0
          ? or(inArray(traderLicences.id, mappedToYard), eq(traderLicences.yardId, locationId))!
          : eq(traderLicences.yardId, locationId),
      );
    }
  }
  const q = String(query.q ?? "").trim();
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(traderLicences.licenceNo, pattern),
        ilike(traderLicences.firmName, pattern),
        ilike(traderLicences.contactName, pattern),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(traderLicences)
    .where(and(...conditions))
    .orderBy(traderLicences.licenceNo);
  const names = await yardNameMap();
  const related = await db
    .select({
      id: traderLicences.id,
      validTo: traderLicences.validTo,
      parentLicenceId: traderLicences.parentLicenceId,
      linkedOldLicenceId: traderLicences.linkedOldLicenceId,
      supersededByLicenceId: traderLicences.supersededByLicenceId,
    })
    .from(traderLicences);
  const byId = new Map(related.map((r) => [r.id, r]));
  const renewedIds = new Set<string>();
  for (const lic of related) {
    if (renewedForMarketYear(lic, my.renewalStart)) renewedIds.add(lic.id);
  }
  const out = [];
  for (const lic of rows) {
    const linkedIds = [lic.parentLicenceId, lic.linkedOldLicenceId, lic.supersededByLicenceId].filter(
      (id): id is string => Boolean(id),
    );
    const reverseRenewed = related.some(
      (r) =>
        renewedIds.has(r.id) &&
        (r.parentLicenceId === lic.id || r.linkedOldLicenceId === lic.id || r.supersededByLicenceId === lic.id),
    );
    const renewed =
      renewedIds.has(lic.id) || linkedIds.some((id) => renewedIds.has(id) || renewedForMarketYear(byId.get(id) ?? { validTo: null }, my.renewalStart)) || reverseRenewed;
    if (query.noticeType === "LATE_RENEWAL" && renewed) continue;
    const name = traderDisplayName(lic);
    const missing: string[] = [];
    if (!name) missing.push("Trader name");
    if (!String(lic.address ?? "").trim()) missing.push("Business address");
    if (!String(lic.licenceNo ?? "").trim()) missing.push("Licence number");
    if (!licenceClass(lic)) missing.push("Licence class");
    const warnings: string[] = [];
    if (!String(lic.mobile ?? "").trim()) warnings.push("Contact number is missing");
    if (!String(lic.email ?? "").trim()) warnings.push("Email address is missing");
    out.push({
      id: lic.id,
      traderName: name,
      firmName: lic.firmName,
      licenceNo: lic.licenceNo,
      licenceClass: licenceClass(lic),
      locationId: lic.yardId,
      locationName: names.get(lic.yardId) ?? lic.yardId,
      status: lic.status,
      renewedForRenewalYear: renewed,
      missingMandatory: missing,
      warnings,
    });
  }
  return {
    currentMarketYear: my.currentMarketYear,
    renewalMarketYear: my.renewalMarketYear,
    traders: out,
  };
}

function formatMaybeDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatNoticeDate(value) : value;
}

function fieldValues(args: {
  noticeType: TraderNoticeType;
  lic: LicenceRow;
  locationName: string;
  dates: TraderNoticeBatchDates;
  currentMarketYear: string;
  renewalMarketYear: string;
  secretaryName: string;
}): Record<string, string> {
  const rawName = traderDisplayName(args.lic);
  const traderName = stripLeadingMs(rawName);
  return {
    TRADER_NAME: traderName,
    FIRM_NAME: args.lic.firmName ?? "",
    TRADER_ADDRESS: String(args.lic.address ?? "").trim(),
    CONTACT_NUMBER: String(args.lic.mobile ?? "").trim(),
    LOCATION: args.locationName,
    LICENSE_NO: String(args.lic.licenceNo ?? "").trim(),
    LICENSE_CLASS: licenceClass(args.lic),
    TRADER_STATUS: args.lic.status,
    EMAIL_ADDRESS: String(args.lic.email ?? "").trim(),
    CURRENT_MARKET_YEAR: args.currentMarketYear,
    RENEWAL_MARKET_YEAR: args.renewalMarketYear,
    NOTICE_DATE: formatMaybeDate(args.dates.noticeDate),
    START_DATE: formatMaybeDate(args.dates.startDate),
    LAST_DATE: formatMaybeDate(args.dates.lastDate),
    DUES_UPTO: args.dates.duesUpto,
    LATE_MONTH: args.dates.lateMonth,
    LATE_FEE_DATE_1: formatMaybeDate(args.dates.lateFeeDate1),
    LATE_FEE_DATE_2: formatMaybeDate(args.dates.lateFeeDate2),
    LATE_END_DATE: formatMaybeDate(args.dates.lateEndDate),
    NOTICE_YEAR: args.dates.noticeYear,
    SECRETARY_NAME: args.secretaryName,
    SECRETARY_SIGNATURE: "",
  };
}

function applyMapping(values: Record<string, string>, mapping: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [placeholder, source] of Object.entries(mapping)) {
    out[placeholder] = values[source] ?? values[placeholder] ?? "";
  }
  for (const [key, value] of Object.entries(values)) {
    if (out[key] == null) out[key] = value;
  }
  return out;
}

async function existingSuccess(licenceId: string, noticeType: TraderNoticeType, renewalMarketYear: string) {
  const [row] = await db
    .select()
    .from(traderNotices)
    .where(
      and(
        eq(traderNotices.licenceId, licenceId),
        eq(traderNotices.noticeType, noticeType),
        eq(traderNotices.renewalMarketYear, renewalMarketYear),
        eq(traderNotices.status, "Successful"),
      ),
    )
    .orderBy(desc(traderNotices.generatedAt))
    .limit(1);
  return row ?? null;
}

async function producePdf(args: {
  templateDocx: Buffer;
  values: Record<string, string>;
  signature: { buffer: Buffer; mime: string } | null;
  converter?: NoticePdfConverter;
}): Promise<{ pdf: Buffer } | { error: string }> {
  const populated = populateNoticeDocx(args.templateDocx, args.values, args.signature);
  const page = readDocxPageSize(args.templateDocx);
  let converted: { pdf: Buffer } | null = null;
  try {
    converted = args.converter
      ? await args.converter.convert(populated)
      : await createNoticePdfConverter().then(async (converter) => {
          try {
            return await converter.convert(populated);
          } finally {
            await converter.close();
          }
        });
  } catch (e) {
    console.warn("[trader-notice] conversion error", e);
    return { error: e instanceof Error ? e.message : "Document conversion failed." };
  }
  if (converted) {
    const check = validateLegalSinglePagePdf(converted.pdf, { landscape: page.landscape });
    if (!check.ok) return { error: check.reason ?? "PDF validation failed." };
    return { pdf: converted.pdf };
  }
  const rendered = await renderNoticePdfFromDocx({
    docx: populated,
    signature: args.signature?.buffer ?? null,
  });
  if (rendered.overflow) return { error: "Content overflow: the notice does not fit on one Legal page." };
  const check = validateLegalSinglePagePdf(rendered.pdf, { landscape: page.landscape });
  if (!check.ok) return { error: check.reason ?? "PDF validation failed." };
  return { pdf: rendered.pdf };
}

export async function generateNotices(req: Request, body: {
  noticeType?: string;
  locationId?: string;
  statusFilter?: string;
  licenceIds?: string[];
  dates?: Partial<TraderNoticeBatchDates>;
  confirmOutsideSchedule?: boolean;
  regenerate?: boolean;
}) {
  const noticeType = parseType(body.noticeType);
  const today = istTodayYmd();
  const my = marketYearForDate(today);
  const warning = scheduleWarning(noticeType, istMonth());
  if (warning && !body.confirmOutsideSchedule) {
    return { needsConfirm: true as const, warning };
  }
  const defaults = defaultBatchDates(today);
  const dates: TraderNoticeBatchDates = { ...defaults, ...(body.dates ?? {}) };
  const ids = [...new Set((body.licenceIds ?? []).map((id) => String(id).trim()).filter(Boolean))];
  if (ids.length === 0) throw Object.assign(new Error("Select at least one trader."), { status: 400 });

  const template = await getActiveTemplate(noticeType);
  if (!template) throw Object.assign(new Error("No active template is available for this notice type."), { status: 400 });
  const mapping = JSON.parse(template.mappingJson || "{}") as Record<string, string>;
  if (!mappingComplete(noticeType, mapping)) {
    throw Object.assign(new Error("The active template is missing mandatory placeholder mappings."), { status: 400 });
  }
  const templateDocx = await loadTemplateDocx(template.blobKey);
  const secretary = await secretaryContext();
  const names = await yardNameMap();

  const batchId = nanoid();
  await db.insert(traderNoticeBatches).values({
    id: batchId,
    noticeType,
    currentMarketYear: my.currentMarketYear,
    renewalMarketYear: my.renewalMarketYear,
    noticeDate: dates.noticeDate,
    startDate: dates.startDate,
    lastDate: dates.lastDate,
    duesUpto: dates.duesUpto,
    lateMonth: dates.lateMonth,
    lateFeeDate1: dates.lateFeeDate1,
    lateFeeDate2: dates.lateFeeDate2,
    lateEndDate: dates.lateEndDate,
    noticeYear: dates.noticeYear,
    locationId: body.locationId && body.locationId !== "ALL" ? body.locationId : null,
    statusFilter: body.statusFilter || "Both",
    outsideSchedule: Boolean(warning),
    createdBy: req.user?.id ?? null,
    createdAt: nowIso(),
  });

  const results: Array<Record<string, unknown>> = [];
  let successCount = 0;
  let failCount = 0;
  let skippedCount = 0;
  let converter: NoticePdfConverter | null = null;

  try {
  for (const licenceId of ids) {
    const [lic] = await db.select().from(traderLicences).where(eq(traderLicences.id, licenceId)).limit(1);
    const noticeId = nanoid();
    const generatedAt = nowIso();
    const base = {
      id: noticeId,
      batchId,
      licenceId,
      traderName: lic ? traderDisplayName(lic) : licenceId,
      firmName: lic?.firmName ?? null,
      licenceNo: lic?.licenceNo ?? null,
      locationName: lic ? names.get(lic.yardId) ?? lic.yardId : null,
      noticeType,
      renewalMarketYear: my.renewalMarketYear,
      templateId: template.id,
      templateVersion: template.version,
      generatedAt,
      generatedBy: req.user?.id ?? null,
    };

    const fail = async (reason: string, warningText?: string) => {
      failCount += 1;
      await db.insert(traderNotices).values({
        ...base,
        status: "Failed",
        failureReason: reason,
        warningText: warningText ?? null,
      });
      results.push({ ...base, status: "Failed", failureReason: reason, warningText });
    };

    const skip = async (reason: string, extra?: Record<string, unknown>) => {
      skippedCount += 1;
      await db.insert(traderNotices).values({
        ...base,
        status: "Skipped",
        failureReason: reason,
      });
      results.push({ ...base, status: "Skipped", failureReason: reason, ...extra });
    };

    if (!lic) {
      await fail("Trader licence was not found.");
      continue;
    }
    if (!(await canAccessLicence(req, lic))) {
      await fail("You do not have permission to generate a notice for this trader.");
      continue;
    }
    const ineligible = licenceEligibleForNotice(lic);
    if (ineligible) {
      await skip(ineligible);
      continue;
    }

    if (noticeType === "LATE_RENEWAL") {
      const renewed = await licenceRenewedForYear(lic, my.renewalStart);
      if (renewed) {
        await skip("Trader has already renewed the licence for the Renewal Market Year.");
        continue;
      }
    }

    const prior = await existingSuccess(lic.id, noticeType, my.renewalMarketYear);
    if (!body.regenerate && prior) {
      await skip("A successful notice of this type already exists for this trader and Renewal Market Year.", {
        existingNoticeId: prior.id,
      });
      continue;
    }

    const missing: string[] = [];
    if (!traderDisplayName(lic)) missing.push("trader name");
    if (!String(lic.address ?? "").trim()) missing.push("business address");
    if (!String(lic.licenceNo ?? "").trim()) missing.push("licence number");
    if (!licenceClass(lic)) missing.push("licence class");
    if (missing.length) {
      await fail(`Missing mandatory information: ${missing.join(", ")}.`);
      continue;
    }

    const warnings: string[] = [];
    if (!String(lic.mobile ?? "").trim()) warnings.push("Contact number is missing.");
    if (!String(lic.email ?? "").trim()) warnings.push("Email address is missing.");
    if (secretary.warning) warnings.push(secretary.warning);

    try {
      const values = applyMapping(
        fieldValues({
          noticeType,
          lic,
          locationName: names.get(lic.yardId) ?? lic.yardId,
          dates,
          currentMarketYear: my.currentMarketYear,
          renewalMarketYear: my.renewalMarketYear,
          secretaryName: secretary.name,
        }),
        mapping,
      );
      converter ??= await createNoticePdfConverter();
      const produced = await producePdf({
        templateDocx,
        values,
        signature: secretary.signature,
        converter,
      });
      if ("error" in produced) {
        await fail(produced.error, warnings.join(" ") || undefined);
        continue;
      }
      const fileName = noticeFileName(traderDisplayName(lic), String(lic.licenceNo), noticeType);
      const blobKey = `trader-notices/pdf/${my.renewalMarketYear}/${noticeId}.pdf`;
      await getUploadBlobStore().put(blobKey, produced.pdf, "application/pdf");
      successCount += 1;
      await db.insert(traderNotices).values({
        ...base,
        status: "Successful",
        warningText: warnings.join(" ") || null,
        pdfBlobKey: blobKey,
        fileName,
        regeneratedAt: prior ? generatedAt : null,
        regeneratedBy: prior ? req.user?.id ?? null : null,
      });
      results.push({
        ...base,
        status: "Successful",
        warningText: warnings.join(" ") || null,
        fileName,
      });
    } catch (e) {
      await fail(e instanceof Error ? e.message : "Notice generation failed.");
    }
  }
  } finally {
    if (converter) await converter.close();
  }

  await db
    .update(traderNoticeBatches)
    .set({ successCount, failCount, skippedCount })
    .where(eq(traderNoticeBatches.id, batchId));

  return {
    needsConfirm: false as const,
    batchId,
    noticeType,
    currentMarketYear: my.currentMarketYear,
    renewalMarketYear: my.renewalMarketYear,
    selected: ids.length,
    successCount,
    failCount,
    skippedCount,
    downloadable: successCount,
    outsideSchedule: Boolean(warning),
    results,
  };
}

export async function regenerateNotice(req: Request, noticeId: string) {
  const [row] = await db.select().from(traderNotices).where(eq(traderNotices.id, noticeId)).limit(1);
  if (!row) throw Object.assign(new Error("Notice not found."), { status: 404 });
  const [lic] = await db.select().from(traderLicences).where(eq(traderLicences.id, row.licenceId)).limit(1);
  if (lic && !(await canAccessLicence(req, lic))) {
    throw Object.assign(new Error("Notice not found."), { status: 404 });
  }
  const [batch] = await db.select().from(traderNoticeBatches).where(eq(traderNoticeBatches.id, row.batchId)).limit(1);
  return generateNotices(req, {
    noticeType: row.noticeType,
    licenceIds: [row.licenceId],
    statusFilter: batch?.statusFilter ?? "Both",
    dates: {
      noticeDate: batch?.noticeDate ?? istTodayYmd(),
      startDate: batch?.startDate ?? "",
      lastDate: batch?.lastDate ?? "",
      duesUpto: batch?.duesUpto ?? "",
      lateMonth: batch?.lateMonth ?? "",
      lateFeeDate1: batch?.lateFeeDate1 ?? "",
      lateFeeDate2: batch?.lateFeeDate2 ?? "",
      lateEndDate: batch?.lateEndDate ?? "",
      noticeYear: batch?.noticeYear ?? "",
    },
    confirmOutsideSchedule: true,
    regenerate: true,
  });
}

export async function listNoticeHistory(req: Request, query: Record<string, unknown>) {
  const conditions = [];
  const year = String(query.renewalMarketYear ?? "").trim();
  const noticeType = String(query.noticeType ?? "").trim();
  const location = String(query.location ?? "").trim();
  const trader = String(query.traderName ?? "").trim();
  const licenceNo = String(query.licenceNo ?? "").trim();
  const status = String(query.status ?? "").trim();
  if (year) conditions.push(eq(traderNotices.renewalMarketYear, year));
  if (noticeType) conditions.push(eq(traderNotices.noticeType, noticeType));
  if (location) conditions.push(ilike(traderNotices.locationName, `%${location}%`));
  if (trader) conditions.push(ilike(traderNotices.traderName, `%${trader}%`));
  if (licenceNo) conditions.push(ilike(traderNotices.licenceNo, `%${licenceNo}%`));
  if (status) conditions.push(eq(traderNotices.status, status));

  const rows = await db
    .select()
    .from(traderNotices)
    .where(conditions.length ? and(...conditions) : sql`true`)
    .orderBy(desc(traderNotices.generatedAt))
    .limit(500);

  const visible = [];
  if (adminOrBypass(req)) {
    visible.push(...rows);
  } else {
    const licenceIds = [...new Set(rows.map((r) => r.licenceId))];
    const licences = licenceIds.length
      ? await db
          .select({ id: traderLicences.id, yardId: traderLicences.yardId })
          .from(traderLicences)
          .where(inArray(traderLicences.id, licenceIds))
      : [];
    const byId = new Map(licences.map((lic) => [lic.id, lic]));
    for (const row of rows) {
      const lic = byId.get(row.licenceId);
      if (lic && (await canAccessLicence(req, lic))) visible.push(row);
    }
  }

  const userIds = [...new Set(visible.flatMap((row) => [row.generatedBy, row.regeneratedBy].filter((id): id is string => Boolean(id))))];
  const userRows = userIds.length
    ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds))
    : [];
  const userNames = new Map(userRows.map((u) => [u.id, u.name]));
  return visible.map((row) => ({
    ...row,
    generatedByName: row.generatedBy ? userNames.get(row.generatedBy) ?? row.generatedBy : null,
    regeneratedByName: row.regeneratedBy ? userNames.get(row.regeneratedBy) ?? row.regeneratedBy : null,
  }));
}

export async function loadNoticePdf(req: Request, id: string): Promise<{ buffer: Buffer; fileName: string } | null> {
  const [row] = await db.select().from(traderNotices).where(eq(traderNotices.id, id)).limit(1);
  if (!row?.pdfBlobKey || row.status !== "Successful") return null;
  const [lic] = await db.select({ id: traderLicences.id, yardId: traderLicences.yardId }).from(traderLicences).where(eq(traderLicences.id, row.licenceId)).limit(1);
  if (!lic || !(await canAccessLicence(req, lic))) return null;
  const buffer = await getUploadBlobStore().get(row.pdfBlobKey);
  if (!buffer) return null;
  return { buffer, fileName: row.fileName || `${id}.pdf` };
}

export async function loadBatchZip(req: Request, batchId: string): Promise<{ buffer: Buffer; fileName: string } | null> {
  const rows = await db
    .select()
    .from(traderNotices)
    .where(and(eq(traderNotices.batchId, batchId), eq(traderNotices.status, "Successful")));
  const files: { name: string; data: Buffer }[] = [];
  const used = new Set<string>();
  for (const row of rows) {
    if (!row.pdfBlobKey) continue;
    const [lic] = await db.select({ id: traderLicences.id, yardId: traderLicences.yardId }).from(traderLicences).where(eq(traderLicences.id, row.licenceId)).limit(1);
    if (!lic || !(await canAccessLicence(req, lic))) continue;
    const buf = await getUploadBlobStore().get(row.pdfBlobKey);
    if (!buf) continue;
    let name = row.fileName || `${row.id}.pdf`;
    if (used.has(name)) name = `${row.licenceNo || row.id}_${name}`;
    used.add(name);
    files.push({ name, data: buf });
  }
  if (files.length === 0) return null;
  return { buffer: zipStore(files), fileName: `trader-notices-${batchId}.zip` };
}

export async function listTemplates() {
  await ensureDefaultTemplates();
  return db.select().from(traderNoticeTemplates).orderBy(desc(traderNoticeTemplates.uploadedAt));
}

export async function uploadTemplate(args: {
  noticeType: TraderNoticeType;
  fileName: string;
  buffer: Buffer;
  userId: string;
}) {
  if (!args.fileName.toLowerCase().endsWith(".docx")) {
    throw Object.assign(new Error("Only Word .docx templates are accepted."), { status: 400 });
  }
  const placeholders = detectDocxPlaceholders(args.buffer);
  const validation = validateTemplatePlaceholders(args.noticeType, placeholders);
  const existing = await db
    .select({ version: traderNoticeTemplates.version })
    .from(traderNoticeTemplates)
    .where(eq(traderNoticeTemplates.noticeType, args.noticeType))
    .orderBy(desc(traderNoticeTemplates.version))
    .limit(1);
  const version = (existing[0]?.version ?? 0) + 1;
  const id = nanoid();
  const blobKey = `trader-notices/templates/${args.noticeType.toLowerCase()}-v${version}-${id}.docx`;
  await getUploadBlobStore().put(
    blobKey,
    args.buffer,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  await db.insert(traderNoticeTemplates).values({
    id,
    noticeType: args.noticeType,
    version,
    fileName: args.fileName,
    blobKey,
    placeholdersJson: JSON.stringify(placeholders),
    mappingJson: JSON.stringify(defaultMapping()),
    status: "Draft",
    uploadedBy: args.userId,
    uploadedAt: nowIso(),
  });
  return { id, version, placeholders, validation };
}

export async function saveTemplateMapping(id: string, mapping: Record<string, string>) {
  const [row] = await db.select().from(traderNoticeTemplates).where(eq(traderNoticeTemplates.id, id)).limit(1);
  if (!row) throw Object.assign(new Error("Template not found."), { status: 404 });
  await db.update(traderNoticeTemplates).set({ mappingJson: JSON.stringify(mapping) }).where(eq(traderNoticeTemplates.id, id));
  return { ok: true };
}

export async function activateTemplate(id: string, userId: string) {
  const [row] = await db.select().from(traderNoticeTemplates).where(eq(traderNoticeTemplates.id, id)).limit(1);
  if (!row) throw Object.assign(new Error("Template not found."), { status: 404 });
  const noticeType = parseType(row.noticeType);
  const placeholders = JSON.parse(row.placeholdersJson || "[]") as string[];
  const validation = validateTemplatePlaceholders(noticeType, placeholders);
  const mapping = JSON.parse(row.mappingJson || "{}") as Record<string, string>;
  if (!validation.ok || !mappingComplete(noticeType, mapping)) {
    throw Object.assign(new Error("Template cannot be activated until mandatory placeholders are present and mapped."), {
      status: 400,
      validation,
    });
  }
  await db
    .update(traderNoticeTemplates)
    .set({ status: "Superseded" })
    .where(and(eq(traderNoticeTemplates.noticeType, noticeType), eq(traderNoticeTemplates.status, "Active")));
  await db
    .update(traderNoticeTemplates)
    .set({ status: "Active", activatedBy: userId, activatedAt: nowIso() })
    .where(eq(traderNoticeTemplates.id, id));
  return { ok: true };
}

export async function previewTemplate(id: string): Promise<{ pdf: Buffer } | { error: string }> {
  const [row] = await db.select().from(traderNoticeTemplates).where(eq(traderNoticeTemplates.id, id)).limit(1);
  if (!row) return { error: "Template not found." };
  const templateDocx = await loadTemplateDocx(row.blobKey);
  const today = istTodayYmd();
  const my = marketYearForDate(today);
  const dates = defaultBatchDates(today);
  const secretary = await secretaryContext();
  const values = applyMapping(
    {
      TRADER_NAME: "Sample Trader",
      FIRM_NAME: "Sample Trader",
      TRADER_ADDRESS: "Margao, Salcete, Goa",
      CONTACT_NUMBER: "9876543210",
      LOCATION: "Margao",
      LICENSE_NO: "1234",
      LICENSE_CLASS: "A",
      TRADER_STATUS: "Active",
      EMAIL_ADDRESS: "trader@example.com",
      CURRENT_MARKET_YEAR: my.currentMarketYear,
      RENEWAL_MARKET_YEAR: my.renewalMarketYear,
      NOTICE_DATE: formatNoticeDate(dates.noticeDate),
      START_DATE: formatNoticeDate(dates.startDate),
      LAST_DATE: formatNoticeDate(dates.lastDate),
      DUES_UPTO: dates.duesUpto,
      LATE_MONTH: dates.lateMonth,
      LATE_FEE_DATE_1: formatNoticeDate(dates.lateFeeDate1),
      LATE_FEE_DATE_2: formatNoticeDate(dates.lateFeeDate2),
      LATE_END_DATE: formatNoticeDate(dates.lateEndDate),
      NOTICE_YEAR: dates.noticeYear,
      SECRETARY_NAME: secretary.name,
      SECRETARY_SIGNATURE: "",
    },
    JSON.parse(row.mappingJson || "{}") as Record<string, string>,
  );
  return producePdf({ templateDocx, values, signature: secretary.signature });
}

export async function loadTemplateFile(id: string): Promise<{ buffer: Buffer; fileName: string } | null> {
  const [row] = await db.select().from(traderNoticeTemplates).where(eq(traderNoticeTemplates.id, id)).limit(1);
  if (!row) return null;
  const buffer = await getUploadBlobStore().get(row.blobKey);
  if (!buffer) return null;
  return { buffer, fileName: row.fileName };
}

export { parseType };
