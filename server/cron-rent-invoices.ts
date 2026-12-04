/**
 * M-03 Rent invoice auto-generation: 1st of each month at 00:01.
 * For each active allotment, creates a Draft rent invoice for the current month if none exists (idempotent).
 * Manual "Generate monthly drafts" also backfills missing months from allotment start through current month
 * (capped lookback) so New Premises Allocation agreements do not require per-month Create Invoice.
 * Resolved monthly rent base uses approved revision or allotment monthly rent (not prior prorated invoice amount).
 * Billing type (FullMonth / Prorated / Overstay) is inferred per agreement dates for each period month.
 * Rows with resolved rent/total at or below zero are skipped (no draft created).
 * No second non-Cancelled invoice for the same asset (`asset_id`) and `period_month` (cron + API).
 *
 * New Premises Allocation: agreement PDF may live on `premises_agreements` while legacy allotment
 * bridges lag; generation treats either source as satisfying US-M02-003 agreement-upload gate.
 */
import { eq, and, gte, lte, isNotNull, inArray } from "drizzle-orm";
import { db } from "./db";
import {
  agreementPremisesLines,
  assetAllotments,
  assets,
  entities,
  entityAllotments,
  premisesAgreements,
  rentInvoices,
  yards,
} from "@shared/db-schema";
import { allocateRentInvoiceNoInTx } from "./rent-invoice-number";
import { buildMonthlyDraftRentBilling } from "./rent-invoice-billing-service";
import { nanoid } from "nanoid";
import { writeAuditLogSystem } from "./audit";
import { tenantLicenceIsGstExempt } from "./gst-exempt";
import { resolveRentInvoiceTdsFields } from "./rent-invoice-tds";
import { isTrackBGovtSubType } from "@shared/track-b-entity";
import { unifiedEntityIdFromTrackB } from "@shared/unified-entity-id";
import { computeRentInvoiceGstInr, rentInvoicePayableWithRounding } from "@shared/rent-invoice-gst";
import { upsertActiveInvoiceRounding } from "./invoice-rounding-persist";
import { getMergedSystemConfig, parseSystemConfigNumber } from "./system-config";
import { rentInvoiceAmountsInvalid } from "@shared/rent-invoice-amount-validation";
import {
  findBlockingRentInvoiceForPremisesMonth,
  normalizeRentInvoiceAssetId,
} from "./rent-invoice-premises-month-uniqueness";

/** Cap manual backfill so one click cannot scan decades of historical allotments. */
const MANUAL_BACKFILL_MAX_MONTHS = 24;

function getFirstAndLastDayOfMonth(yyyy: number, mm: number): { first: string; last: string } {
  const first = `${yyyy}-${String(mm).padStart(2, "0")}-01`;
  const lastDate = new Date(yyyy, mm, 0);
  const last = `${yyyy}-${String(mm).padStart(2, "0")}-${String(lastDate.getDate()).padStart(2, "0")}`;
  return { first, last };
}

function ymFromYmd(ymd: string): string {
  return String(ymd).trim().slice(0, 7);
}

/** Inclusive YYYY-MM range. */
export function listPeriodMonthsInclusive(fromYm: string, toYm: string): string[] {
  const from = fromYm.trim().slice(0, 7);
  const to = toYm.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to) return [];
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function shiftYm(ym: string, deltaMonths: number): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const abs = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(abs / 12);
  const nm = (abs % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

async function loadPremisesAgreementDocByLegacyAllotmentId(): Promise<Map<string, string>> {
  const rows = await db
    .select({
      legacyAssetAllotmentId: agreementPremisesLines.legacyAssetAllotmentId,
      legacyEntityAllotmentId: agreementPremisesLines.legacyEntityAllotmentId,
      agreementDocFile: premisesAgreements.agreementDocFile,
    })
    .from(agreementPremisesLines)
    .innerJoin(premisesAgreements, eq(agreementPremisesLines.agreementId, premisesAgreements.id))
    .where(isNotNull(premisesAgreements.agreementDocFile));

  const map = new Map<string, string>();
  for (const row of rows) {
    const doc = row.agreementDocFile?.trim();
    if (!doc) continue;
    if (row.legacyAssetAllotmentId) map.set(row.legacyAssetAllotmentId, doc);
    if (row.legacyEntityAllotmentId) map.set(row.legacyEntityAllotmentId, doc);
  }
  return map;
}

function allotmentHasAgreementDoc(
  allotmentId: string,
  directDoc: string | null | undefined,
  premisesDocByAllotment: Map<string, string>,
): boolean {
  if (directDoc && String(directDoc).trim()) return true;
  return Boolean(premisesDocByAllotment.get(allotmentId)?.trim());
}

type GenContext = {
  yardByAssetPk: Record<string, string | null | undefined>;
  yardCodeById: Map<string, string | null | undefined>;
  premisesDocByAllotment: Map<string, string>;
  rentCgstPct: number;
  rentSgstPct: number;
  entityById: Record<string, { id: string; subType: string | null }>;
};

async function createTraderLicenceDraft(
  allotment: typeof assetAllotments.$inferSelect,
  periodMonth: string,
  ctx: GenContext,
  existingAllotmentIds: Set<string>,
): Promise<"created" | "skipped"> {
  if (existingAllotmentIds.has(allotment.id)) return "skipped";
  if (String((allotment as { approvalStatus?: string }).approvalStatus ?? "Approved") !== "Approved") {
    return "skipped";
  }
  if (!allotmentHasAgreementDoc(allotment.id, allotment.agreementDocFile, ctx.premisesDocByAllotment)) {
    return "skipped";
  }
  const configuredRent = Number(allotment.monthlyRent ?? 0);
  if (!Number.isFinite(configuredRent) || configuredRent <= 0.01) return "skipped";
  const yardId = ctx.yardByAssetPk[allotment.assetId];
  if (!yardId) return "skipped";

  const built = await buildMonthlyDraftRentBilling(allotment.id, periodMonth);
  if (!built.ok) return "skipped";
  const rentAmount = built.calculation.rentAmount;
  const calc = built.calculation;

  const gstExempt = Boolean(allotment.traderLicenceId && (await tenantLicenceIsGstExempt(allotment.traderLicenceId)));
  const isGovtEntity = gstExempt;
  let cgst = 0;
  let sgst = 0;
  let rounding = rentInvoicePayableWithRounding(rentAmount, 0, 0, 0);
  if (!gstExempt) {
    const g = computeRentInvoiceGstInr(rentAmount, false, ctx.rentCgstPct, ctx.rentSgstPct);
    cgst = g.cgst;
    sgst = g.sgst;
    rounding = rentInvoicePayableWithRounding(rentAmount, 0, cgst, sgst);
  }
  const totalAmount = rounding.finalAmount;
  const tdsRes = await resolveRentInvoiceTdsFields({
    tenantLicenceId: allotment.traderLicenceId,
    rentAmount,
    periodMonth,
    isGstExemptTenant: gstExempt,
  });
  const tdsApplicable = "error" in tdsRes ? false : tdsRes.tdsApplicable;
  const tdsAmount = "error" in tdsRes ? 0 : tdsRes.tdsAmount;

  if (rentInvoiceAmountsInvalid(rentAmount, totalAmount)) return "skipped";

  const assetPkTl = (await normalizeRentInvoiceAssetId(allotment.assetId)) ?? allotment.assetId;
  const premisesClashTl = await findBlockingRentInvoiceForPremisesMonth(assetPkTl, periodMonth);
  if (premisesClashTl) return "skipped";

  const id = nanoid();
  await db.transaction(async (tx) => {
    const invoiceNo = await allocateRentInvoiceNoInTx(tx, {
      yardId,
      periodMonth,
      yardCode: ctx.yardCodeById.get(yardId) ?? undefined,
    });
    await tx.insert(rentInvoices).values({
      id,
      allotmentId: allotment.id,
      allotmentKind: "TraderLicence",
      tenantLicenceId: allotment.traderLicenceId,
      entityId: null,
      assetId: assetPkTl,
      yardId,
      periodMonth,
      billingType: calc.billingType,
      occupancyFrom: calc.occupancyFrom,
      occupancyTo: calc.occupancyTo,
      daysInMonth: calc.daysInMonth,
      billableDays: calc.billableDays,
      billingFactor: calc.billingFactor,
      baseMonthlyRent: calc.baseMonthlyRent,
      billingConfigJson: JSON.stringify(calc.configSnapshot),
      rentAmount,
      nonGstChargesJson: null,
      cgst,
      sgst,
      totalAmount,
      isGovtEntity,
      tdsApplicable,
      tdsAmount,
      status: "Draft",
      invoiceNo,
      doUser: null,
      dvUser: null,
      daUser: null,
      generatedAt: null,
      approvedAt: null,
    });
    await upsertActiveInvoiceRounding({
      invoiceId: id,
      invoiceModule: "M-03-Rent",
      invoiceNo,
      rounding,
      createdBy: null,
      tx,
    });
  });
  existingAllotmentIds.add(allotment.id);
  return "created";
}

async function createEntityDraft(
  ea: typeof entityAllotments.$inferSelect,
  periodMonth: string,
  ctx: GenContext,
  existingAllotmentIds: Set<string>,
): Promise<"created" | "skipped"> {
  const ent = ctx.entityById[ea.entityId];
  if (!ent || isTrackBGovtSubType(ent.subType)) return "skipped";
  if (!allotmentHasAgreementDoc(ea.id, ea.agreementDocFile, ctx.premisesDocByAllotment)) return "skipped";
  const baseRentNum = Number(ea.monthlyRent ?? 0);
  if (!Number.isFinite(baseRentNum) || baseRentNum <= 0.01) return "skipped";
  if (existingAllotmentIds.has(ea.id)) return "skipped";
  const yardId = ctx.yardByAssetPk[ea.assetId];
  if (!yardId) return "skipped";

  const built = await buildMonthlyDraftRentBilling(ea.id, periodMonth);
  if (!built.ok) return "skipped";
  const rentAmount = built.calculation.rentAmount;
  const calc = built.calculation;

  const gstApplicableEntity = Boolean(ea.gstApplicable);
  const isGovtEntity = !gstApplicableEntity;
  let cgst = 0;
  let sgst = 0;
  let rounding = rentInvoicePayableWithRounding(rentAmount, 0, 0, 0);
  if (gstApplicableEntity) {
    const g = computeRentInvoiceGstInr(rentAmount, false, ctx.rentCgstPct, ctx.rentSgstPct);
    cgst = g.cgst;
    sgst = g.sgst;
    rounding = rentInvoicePayableWithRounding(rentAmount, 0, cgst, sgst);
  }
  const totalAmount = rounding.finalAmount;

  const gstExempt = !ea.gstApplicable;
  const tdsRes = await resolveRentInvoiceTdsFields({
    tenantLicenceId: unifiedEntityIdFromTrackB(ea.entityId),
    rentAmount,
    periodMonth,
    isGstExemptTenant: gstExempt,
  });
  const tdsApplicable = "error" in tdsRes ? false : tdsRes.tdsApplicable;
  const tdsAmount = "error" in tdsRes ? 0 : tdsRes.tdsAmount;

  if (rentInvoiceAmountsInvalid(rentAmount, totalAmount)) return "skipped";

  const assetPkEnt = (await normalizeRentInvoiceAssetId(ea.assetId)) ?? ea.assetId;
  const premisesClashEnt = await findBlockingRentInvoiceForPremisesMonth(assetPkEnt, periodMonth);
  if (premisesClashEnt) return "skipped";

  const id = nanoid();
  await db.transaction(async (tx) => {
    const invoiceNo = await allocateRentInvoiceNoInTx(tx, {
      yardId,
      periodMonth,
      yardCode: ctx.yardCodeById.get(yardId) ?? undefined,
    });

    await tx.insert(rentInvoices).values({
      id,
      allotmentId: ea.id,
      allotmentKind: "Entity",
      tenantLicenceId: unifiedEntityIdFromTrackB(ea.entityId),
      entityId: ea.entityId,
      assetId: assetPkEnt,
      yardId,
      periodMonth,
      billingType: calc.billingType,
      occupancyFrom: calc.occupancyFrom,
      occupancyTo: calc.occupancyTo,
      daysInMonth: calc.daysInMonth,
      billableDays: calc.billableDays,
      billingFactor: calc.billingFactor,
      baseMonthlyRent: calc.baseMonthlyRent,
      billingConfigJson: JSON.stringify(calc.configSnapshot),
      rentAmount,
      nonGstChargesJson: null,
      cgst,
      sgst,
      totalAmount,
      isGovtEntity,
      tdsApplicable,
      tdsAmount,
      status: "Draft",
      invoiceNo,
      doUser: null,
      dvUser: null,
      daUser: null,
      generatedAt: null,
      approvedAt: null,
    });
    await upsertActiveInvoiceRounding({
      invoiceId: id,
      invoiceModule: "M-03-Rent",
      invoiceNo,
      rounding,
      createdBy: null,
      tx,
    });
  });

  existingAllotmentIds.add(ea.id);
  return "created";
}

function monthsForAllotment(
  fromDate: string,
  toDate: string,
  currentPeriodMonth: string,
  /** Full fromDate→current catch-up (New Premises Allocation bridges only). */
  backfillPending: boolean,
): string[] {
  const startYm = ymFromYmd(fromDate);
  const endYm = ymFromYmd(toDate);
  if (!backfillPending) {
    if (startYm <= currentPeriodMonth && endYm >= currentPeriodMonth) return [currentPeriodMonth];
    return [];
  }
  let from = startYm;
  const floor = shiftYm(currentPeriodMonth, -(MANUAL_BACKFILL_MAX_MONTHS - 1));
  if (from < floor) from = floor;
  let to = currentPeriodMonth;
  if (endYm < to) to = endYm;
  return listPeriodMonthsInclusive(from, to);
}

export async function generateRentInvoicesForCurrentMonth(options?: {
  /** When true (e.g. manual API), caller writes user audit; skip system/cron audit row. */
  skipSystemAudit?: boolean;
  /**
   * When true (manual Generate Monthly Drafts), New Premises Allocation bridges also get
   * missing drafts from agreement fromDate through the current month (capped lookback).
   * Legacy-only allotments still get the current month only.
   */
  backfillFromAgreementStart?: boolean;
}): Promise<{
  created: number;
  skipped: number;
  periodMonth: string;
  periodMonths: string[];
}> {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = now.getMonth() + 1;
  const currentPeriodMonth = `${yyyy}-${String(mm).padStart(2, "0")}`;
  const { first: curFirst, last: curLast } = getFirstAndLastDayOfMonth(yyyy, mm);
  const backfill = Boolean(options?.backfillFromAgreementStart);

  const mergedCfg = await getMergedSystemConfig();
  const rentCgstPct = parseSystemConfigNumber(mergedCfg, "rent_invoice_cgst_percent");
  const rentSgstPct = parseSystemConfigNumber(mergedCfg, "rent_invoice_sgst_percent");

  const assetRows = await db
    .select({ id: assets.id, assetId: assets.assetId, yardId: assets.yardId })
    .from(assets);
  const yardByAssetPk = Object.fromEntries(assetRows.map((a) => [a.id, a.yardId]));
  const yardCodeRows = await db.select({ id: yards.id, code: yards.code }).from(yards);
  const yardCodeById = new Map(yardCodeRows.map((y) => [y.id, y.code]));
  const premisesDocByAllotment = await loadPremisesAgreementDocByLegacyAllotmentId();

  const entityRows = await db.select({ id: entities.id, subType: entities.subType }).from(entities);
  const entityById = Object.fromEntries(entityRows.map((e) => [e.id, e]));

  const ctx: GenContext = {
    yardByAssetPk,
    yardCodeById,
    premisesDocByAllotment,
    rentCgstPct,
    rentSgstPct,
    entityById,
  };

  // Only allotments that overlap the current month (active tenancies needing drafts now / catch-up).
  const activeAllotments = await db
    .select()
    .from(assetAllotments)
    .where(
      and(
        eq(assetAllotments.status, "Active"),
        gte(assetAllotments.toDate, curFirst),
        lte(assetAllotments.fromDate, curLast),
      ),
    );

  const activeEntityRows = await db
    .select()
    .from(entityAllotments)
    .where(
      and(
        eq(entityAllotments.status, "Active"),
        eq(entityAllotments.approvalStatus, "Approved"),
        gte(entityAllotments.toDate, curFirst),
        lte(entityAllotments.fromDate, curLast),
      ),
    );

  // Multi-month catch-up only for recently approved New Premises Allocation bridges
  // (avoids filling years of historical gaps on every manual Generate click).
  const premisesBridgeIds = new Set<string>();
  if (backfill) {
    const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const recentBridgeRows = await db
      .select({
        legacyAssetAllotmentId: agreementPremisesLines.legacyAssetAllotmentId,
        legacyEntityAllotmentId: agreementPremisesLines.legacyEntityAllotmentId,
      })
      .from(agreementPremisesLines)
      .innerJoin(premisesAgreements, eq(agreementPremisesLines.agreementId, premisesAgreements.id))
      .where(
        and(
          eq(premisesAgreements.approvalStatus, "Approved"),
          gte(premisesAgreements.approvedAt, cutoff),
        ),
      );
    for (const row of recentBridgeRows) {
      if (row.legacyAssetAllotmentId) premisesBridgeIds.add(row.legacyAssetAllotmentId);
      if (row.legacyEntityAllotmentId) premisesBridgeIds.add(row.legacyEntityAllotmentId);
    }
  }

  const allIds = [...activeAllotments.map((a) => a.id), ...activeEntityRows.map((e) => e.id)];
  const existingRows =
    allIds.length === 0
      ? []
      : await db
          .select({ allotmentId: rentInvoices.allotmentId, periodMonth: rentInvoices.periodMonth })
          .from(rentInvoices)
          .where(inArray(rentInvoices.allotmentId, allIds));

  const existingByAllotment = new Map<string, Set<string>>();
  for (const row of existingRows) {
    let set = existingByAllotment.get(row.allotmentId);
    if (!set) {
      set = new Set();
      existingByAllotment.set(row.allotmentId, set);
    }
    set.add(row.periodMonth);
  }

  let created = 0;
  let skipped = 0;
  const createdInvoiceIds: string[] = [];
  const createdMonths = new Set<string>();

  for (const allotment of activeAllotments) {
    const existing = existingByAllotment.get(allotment.id) ?? new Set<string>();
    // Catch up missing months from agreement start for New Premises Allocation bridges only.
    const doBackfill = backfill && premisesBridgeIds.has(allotment.id);
    const months = monthsForAllotment(allotment.fromDate, allotment.toDate, currentPeriodMonth, doBackfill);
    for (const periodMonth of months) {
      if (existing.has(periodMonth)) {
        skipped += 1;
        continue;
      }
      const result = await createTraderLicenceDraft(allotment, periodMonth, ctx, new Set());
      if (result === "created") {
        created += 1;
        createdInvoiceIds.push(`${allotment.id}:${periodMonth}`);
        createdMonths.add(periodMonth);
        existing.add(periodMonth);
      } else {
        skipped += 1;
      }
    }
  }

  for (const ea of activeEntityRows) {
    const existing = existingByAllotment.get(ea.id) ?? new Set<string>();
    const doBackfill = backfill && premisesBridgeIds.has(ea.id);
    const months = monthsForAllotment(ea.fromDate, ea.toDate, currentPeriodMonth, doBackfill);
    for (const periodMonth of months) {
      if (existing.has(periodMonth)) {
        skipped += 1;
        continue;
      }
      const result = await createEntityDraft(ea, periodMonth, ctx, new Set());
      if (result === "created") {
        created += 1;
        createdInvoiceIds.push(`${ea.id}:${periodMonth}`);
        createdMonths.add(periodMonth);
        existing.add(periodMonth);
      } else {
        skipped += 1;
      }
    }
  }

  const periodMonths = createdMonths.size > 0 ? [...createdMonths].sort() : [currentPeriodMonth];

  if (createdInvoiceIds.length > 0 && !options?.skipSystemAudit) {
    writeAuditLogSystem({
      module: "Rent/Tax",
      action: "CronGenerateMonthlyDrafts",
      recordId: currentPeriodMonth,
      afterValue: {
        periodMonth: currentPeriodMonth,
        periodMonths,
        createdCount: createdInvoiceIds.length,
        invoiceIds: createdInvoiceIds,
      },
    }).catch((e) => console.error("Audit log failed:", e));
  }

  return { created, skipped, periodMonth: currentPeriodMonth, periodMonths };
}
