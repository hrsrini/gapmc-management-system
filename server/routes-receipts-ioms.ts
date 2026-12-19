/**
 * IOMS M-05: Receipts Online — central receipt engine.
 * Receipt numbers: GAPLMB/[LOC]/[FY]/[HEAD]/[NNN]
 */
import type { Express, Request } from "express";
import { eq, desc, and, or, sql, inArray } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "./db";
import { yards, receiptSequence, iomsReceipts, paymentGatewayLog, rentInvoices, manualReceiptTypes, tallyLedgers } from "@shared/db-schema";
import { buildIomsReceiptPdf } from "./receipt-pdf";
import { attachCreatedByDisplayNames } from "./ioms-receipt-created-by-display";
import { attachPayerDisplayNames } from "./ioms-receipt-payer-display";
import { attachReceiptLicenceNos } from "./ioms-receipt-licence-display";
import { resolveReceiptGeneratedAt, withReceiptGeneratedAt } from "./receipt-generated-at";
import {
  recordChequeDishonourLedgerForM03Receipt,
  applyM03ReceiptToRentDepositLedger,
} from "./rent-deposit-ledger-from-receipt";
import {
  applyM03ReceiptToRentDepositLedgerWhenSettled,
  maybeMarkM03InvoicePaidFromSettledReceipts,
  handleDepositedChequeNotCleared,
  getReceiptDepositContext,
  revertM03InvoicesAfterChequeDishonour,
  m03InvoiceIdsCoveredByReceipt,
} from "./receipt-deposit-service";
import { initialDepositStatusForPaymentMode } from "@shared/receipt-deposit";
import { m03ReceiptPrincipalTowardInvoice } from "@shared/m03-receipt-breakdown";
import { nanoid } from "nanoid";
import { getRequestClientIp, writeAuditLog, writeAuditLogSystem } from "./audit";
import { sendApiError } from "./api-errors";
import { tenantLicenceIsGstExempt } from "./gst-exempt";
import { applyPaymentGatewayCallback } from "./payment-gateway-callback";
import { isPaymentWebhookHmacMandatory, verifyPaymentWebhookHmac } from "./payment-webhook-hmac";
import { getMergedSystemConfig, parseSystemConfigNumber } from "./system-config";
import { computeDelayedRentInterest, rentInterestDueDateIso, todayIsoLocal } from "./rent-interest";
import { getM03RentReceiptArrearsDisclosure, type RentReceiptArrearsDisclosure } from "./rent-receipt-arrears";
import { resolveRentFormalAllotmentRefNo } from "./rent-allotment-reference";
import { parseUnifiedEntityId } from "@shared/unified-entity-id";
import {
  abbreviateReceiptHeadCode,
  manualReceiptPostingHead,
} from "@shared/manual-receipt-types";
import { isM05ConsolidatedReceipt } from "@shared/manual-consolidated-receipt";

async function applyManualReceiptPostingHeads<T extends {
  sourceModule?: string | null;
  sourceRecordId?: string | null;
  manualReceiptTypeId?: string | null;
  revenueHead?: string | null;
  m03BreakdownJson?: string | null;
}>(rows: T[]): Promise<T[]> {
  const typeIds = Array.from(
    new Set(
      rows
        .filter(
          (r) =>
            String(r.sourceModule ?? "").trim() === "M-05-MANUAL" &&
            r.manualReceiptTypeId &&
            !isM05ConsolidatedReceipt(r),
        )
        .map((r) => String(r.manualReceiptTypeId)),
    ),
  );
  const types =
    typeIds.length === 0
      ? []
      : await db
          .select({ id: manualReceiptTypes.id, ledgerName: manualReceiptTypes.ledgerName })
          .from(manualReceiptTypes)
          .where(inArray(manualReceiptTypes.id, typeIds));
  const headById = new Map(types.map((t) => [t.id, manualReceiptPostingHead(t.ledgerName)]));
  return rows.map((r) => {
    if (String(r.sourceModule ?? "").trim() !== "M-05-MANUAL") return r;
    if (isM05ConsolidatedReceipt(r)) return { ...r, revenueHead: "Consolidated" };
    if (!r.manualReceiptTypeId) return r;
    const head = headById.get(String(r.manualReceiptTypeId));
    return head ? { ...r, revenueHead: head } : r;
  });
}

async function dishonourRecomputationHint(
  existing: typeof iomsReceipts.$inferSelect,
): Promise<string> {
  const today = todayIsoLocal();
  const cfg = await getMergedSystemConfig();
  const rateRaw = parseSystemConfigNumber(cfg, "rent_arrears_interest_percent_per_annum");
  const rate = rateRaw > 0 ? rateRaw : 15;
  const bankHint = String(cfg.rent_dishonour_bank_charge_hint ?? "").trim();
  const bankChargeInr = parseSystemConfigNumber(cfg, "rent_dishonour_bank_charge_inr");

  if (existing.revenueHead === "Rent" && existing.sourceModule === "M-03" && existing.sourceRecordId) {
    const [inv] = await db
      .select()
      .from(rentInvoices)
      .where(eq(rentInvoices.id, existing.sourceRecordId))
      .limit(1);
    if (!inv) {
      return `Rent receipt reversed; linked invoice ${existing.sourceRecordId} not found. Adjust ledger per finance.`;
    }
    const due = rentInterestDueDateIso(inv.periodMonth);
    const principal =
      Number(inv.rentAmount ?? 0) ||
      Number(inv.totalAmount ?? 0) ||
      Number(existing.totalAmount ?? 0);
    if (!due) {
      return `Rent receipt reversed; invoice periodMonth "${inv.periodMonth}" is not YYYY-MM — set due date manually. Principal reference ₹${principal.toFixed(2)}. Adjust deposit / re-bill per finance.`;
    }
    const computed = computeDelayedRentInterest({
      rentAmount: principal,
      periodMonth: String(inv.periodMonth),
      asOfDateIso: today,
      percentPerAnnum: rate,
    });
    let msg = `Rent dishonour: delayed-rent interest (due ${due}) as of ${today}: N=${computed.nMonths} month(s) at ${rate}% p.a. on ₹${principal.toFixed(2)} (rent base) → ₹${computed.interestRounded.toFixed(0)} rounded to nearest ₹ (exact ₹${computed.interestExact.toFixed(4)}; ongoing accrual posts via M-03 arrears cron when configured).`;
    if (bankChargeInr > 0) msg += ` Reference bank charge (config): ₹${bankChargeInr.toFixed(2)} (not posted).`;
    if (bankHint) msg += ` ${bankHint}`;
    return msg;
  }

  if (existing.sourceModule === "M-04" && existing.sourceRecordId) {
    return `Receipt reversed; source M-04 record ${existing.sourceRecordId}. Review market fee / arrival and re-bill per yard rules.`;
  }

  return "Receipt reversed; review linked source module records and ledgers per finance.";
}

function allowAuthenticatedPaymentCallbackSimulate(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.PAYMENT_DEV_CALLBACK_ENABLED === "true";
}

/** Phase 1 (client): in-app cash / cheque (+ DD); electronic gateway later. */
const PHASE1_PAYMENT_MODES = new Set(["Cash", "Cheque", "DD"]);

export class ReceiptPaymentModeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReceiptPaymentModeError";
  }
}

class ReceiptUnifiedEntityIdError extends Error {
  constructor() {
    super("unifiedEntityId must be TA:<id> | TB:<id> | AH:<id>");
    this.name = "ReceiptUnifiedEntityIdError";
  }
}

function normalizeReceiptUnifiedEntityId(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (!t) return null;
  if (!parseUnifiedEntityId(t)) throw new ReceiptUnifiedEntityIdError();
  return t;
}

function assertPhase1PaymentMode(mode: string): void {
  if (process.env.RECEIPT_ALLOW_ANY_PAYMENT_MODE === "true") return;
  const m = String(mode ?? "").trim();
  // Allow Online when gateway initiation is enabled (UAT / Phase-2 prep).
  if (m === "Online" && process.env.PAYMENT_GATEWAY_INIT_ENABLED === "true") return;
  if (!PHASE1_PAYMENT_MODES.has(m)) {
    throw new ReceiptPaymentModeError(`Phase 1: paymentMode must be Cash, Cheque, or DD (got "${m || "empty"}").`);
  }
}

/** Counter dues (M-02 outstanding): cash, cheque, DD, or counter-recorded NEFT/RTGS (Online + UTR). */
function assertCounterDuesPaymentMode(mode: string): void {
  if (process.env.RECEIPT_ALLOW_ANY_PAYMENT_MODE === "true") return;
  const m = String(mode ?? "").trim();
  if (m === "Cash" || m === "Cheque" || m === "DD" || m === "Online") return;
  throw new ReceiptPaymentModeError(
    `Counter payment: paymentMode must be Cash, Cheque, DD, or Online (got "${m || "empty"}").`,
  );
}

function getFinancialYear(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  // April start: FY 2025 = Apr 2025 - Mar 2026
  if (m >= 3) return `${y}-${String(y + 1).slice(-2)}`;
  return `${y - 1}-${String(y).slice(-2)}`;
}

/**
 * Generate next receipt number and increment sequence (atomic).
 * Head codes come from shared `abbreviateReceiptHeadCode` so Case E uses SDEP/SDRF
 * (not MISC) and stays aligned with STANDARD_REVENUE_HEADS.
 */
export async function generateNextReceiptNo(
  yardId: string,
  revenueHead: string
): Promise<string> {
  const headCode = abbreviateReceiptHeadCode(revenueHead);
  const fy = getFinancialYear();

  const [yard] = await db.select({ code: yards.code }).from(yards).where(eq(yards.id, yardId));
  const loc = yard?.code ?? "LOC";

  const nextSeq = await db.transaction(async (tx) => {
    await tx.insert(receiptSequence).values({
      yardId,
      revenueHead,
      financialYear: fy,
      lastSeq: 0,
    }).onConflictDoNothing();
    const [updated] = await tx
      .update(receiptSequence)
      .set({ lastSeq: sql`${receiptSequence.lastSeq} + 1` })
      .where(
        and(
          eq(receiptSequence.yardId, yardId),
          eq(receiptSequence.revenueHead, revenueHead),
          eq(receiptSequence.financialYear, fy)
        )
      )
      .returning({ lastSeq: receiptSequence.lastSeq });
    return updated?.lastSeq ?? 1;
  });

  return `GAPLMB/${loc}/${fy}/${headCode}/${String(nextSeq).padStart(4, "0")}`;
}

function isPgUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string; message?: string };
  if (String(e?.code ?? "") === "23505") return true;
  const msg = String(e?.message ?? "").toLowerCase();
  return msg.includes("ioms_receipts_receipt_no_unique") || msg.includes("duplicate key");
}

/** Internal: create a receipt (called by M-02, M-03, M-04, M-06, M-08). */
export async function createIomsReceipt(params: {
  yardId: string;
  revenueHead: string;
  payerName?: string;
  payerType?: string;
  payerRefId?: string;
  /** FR-AST-014 phase-1: grace period transaction flag (licence expired but within window). */
  isGracePeriod?: boolean;
  amount: number;
  cgst?: number;
  sgst?: number;
  /** M-03 rent: TDS on rent component (194-I), copied from `rent_invoices.tds_amount` when applicable. */
  tdsAmount?: number;
  paymentMode: string;
  sourceModule?: string;
  sourceRecordId?: string;
  /** When set, must be `TA:|TB:|AH:` (M-02 unified entity register). */
  unifiedEntityId?: string | null;
  /** M-03 combined rent + arrears interest: JSON with rentAmount, interestAmount, interestLedgerEntryIds. */
  m03BreakdownJson?: string | null;
  /** When set, stored as total_amount (e.g. GST base+tax + interest > amount+cgst+sgst). */
  totalAmountOverride?: number | null;
  createdBy: string;
  /** Outstanding-dues counter pay: allows Online with UTR (not gateway-only). */
  counterDuesPayment?: boolean;
  chequeNo?: string | null;
  bankName?: string | null;
  chequeDate?: string | null;
  gatewayRef?: string | null;
  /** Calendar date YYYY-MM-DD for receipt timestamp (counter payment date). */
  paymentDateYmd?: string | null;
  manualReceiptTypeId?: string | null;
  payerPartyType?: string | null;
  payerAddress?: string | null;
  payerContact?: string | null;
  premisesAssetId?: string | null;
  applicationRef?: string | null;
  narration?: string | null;
  /** Request context for Active Login / HO collection dimensions (server-derived). */
  req?: import("express").Request | null;
  /** Override accounting location (defaults to yardId). */
  accountingLocationId?: string | null;
  collectionLocationId?: string | null;
  originalTransactionLocationId?: string | null;
  collectionAccountId?: string | null;
  parentTransactionId?: string | null;
}): Promise<{ id: string; receiptNo: string }> {
  if (params.counterDuesPayment) {
    assertCounterDuesPaymentMode(params.paymentMode);
  } else {
    assertPhase1PaymentMode(params.paymentMode);
  }

  const { resolveReceiptLocationDimensions } = await import("./receipt-location-dimensions");
  const loc = resolveReceiptLocationDimensions(params.req ?? null, {
    accountingLocationId: String(params.accountingLocationId ?? params.yardId).trim(),
    collectionLocationId: params.collectionLocationId,
    originalTransactionLocationId: params.originalTransactionLocationId,
    collectionAccountId: params.collectionAccountId,
    parentTransactionId: params.parentTransactionId,
  });

  const { normalizeM03ReceiptGstFields } = await import("./m03-receipt-gst-display");
  const gstNorm = await normalizeM03ReceiptGstFields({
    revenueHead: params.revenueHead,
    amount: params.amount,
    cgst: params.cgst,
    sgst: params.sgst,
    sourceModule: params.sourceModule,
    sourceRecordId: params.sourceRecordId,
    m03BreakdownJson: params.m03BreakdownJson,
  });
  const amount = gstNorm.amount;
  const cgst = gstNorm.cgst;
  const sgst = gstNorm.sgst;

  const baseTotal = Math.round((amount + cgst + sgst) * 100) / 100;
  const totalAmount =
    params.totalAmountOverride != null && Number.isFinite(params.totalAmountOverride)
      ? Math.round(Number(params.totalAmountOverride) * 100) / 100
      : baseTotal;
  const ymd = params.paymentDateYmd != null ? String(params.paymentDateYmd).trim().slice(0, 10) : "";
  const now =
    ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${ymd}T12:00:00.000Z` : new Date().toISOString();
  const unifiedEntityId = normalizeReceiptUnifiedEntityId(params.unifiedEntityId);

  // Retry on rare receipt_no races (sequence gaps / concurrent inserts).
  const maxAttempts = 5;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Series from collection location (HO series when HO collects for a yard).
    const receiptNo = await generateNextReceiptNo(loc.seriesYardId, params.revenueHead);
    const id = nanoid();
    try {
      await db.insert(iomsReceipts).values({
        id,
        receiptNo,
        yardId: loc.yardId,
        activeLoginLocationId: loc.activeLoginLocationId,
        collectionLocationId: loc.collectionLocationId,
        accountingLocationId: loc.accountingLocationId,
        originalTransactionLocationId: loc.originalTransactionLocationId,
        collectionAccountId: loc.collectionAccountId,
        parentTransactionId: loc.parentTransactionId,
        revenueHead: params.revenueHead,
        payerName: params.payerName ?? null,
        payerType: params.payerType ?? null,
        payerRefId: params.payerRefId ?? null,
        isGracePeriod: Boolean(params.isGracePeriod),
        amount,
        cgst,
        sgst,
        totalAmount,
        tdsAmount: Number(params.tdsAmount ?? 0) || 0,
        paymentMode: params.paymentMode,
        gatewayRef: params.gatewayRef ?? null,
        chequeNo: params.chequeNo ?? null,
        bankName: params.bankName ?? null,
        chequeDate: params.chequeDate ?? null,
        sourceModule: params.sourceModule ?? null,
        sourceRecordId: params.sourceRecordId ?? null,
        m03BreakdownJson:
          params.m03BreakdownJson != null && String(params.m03BreakdownJson).trim() !== ""
            ? String(params.m03BreakdownJson)
            : null,
        unifiedEntityId,
        manualReceiptTypeId: params.manualReceiptTypeId ?? null,
        payerPartyType: params.payerPartyType ?? null,
        payerAddress: params.payerAddress ?? null,
        payerContact: params.payerContact ?? null,
        premisesAssetId: params.premisesAssetId ?? null,
        applicationRef: params.applicationRef ?? null,
        narration: params.narration ?? null,
        qrCodeUrl: `/api/ioms/receipts/public/qr?receiptNo=${encodeURIComponent(receiptNo)}`,
        pdfUrl: null,
        status: "Pending",
        createdBy: params.createdBy,
        createdAt: now,
      });
      return { id, receiptNo };
    } catch (err) {
      lastErr = err;
      if (!isPgUniqueViolation(err) || attempt === maxAttempts) throw err;
      console.warn(
        `[receipts] receipt_no unique collision on attempt ${attempt} (${receiptNo}); retrying`,
      );
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Failed to allocate unique receipt number");
}

export function registerReceiptsIomsRoutes(app: Express) {
  // Public PNG QR (embed in UI / print); must stay before /:id and match auth public list
  app.get("/api/ioms/receipts/public/qr", async (req, res) => {
    try {
      const raw = req.query.receiptNo;
      const receiptNo = typeof raw === "string" ? decodeURIComponent(raw.trim()) : "";
      if (!receiptNo) {
        return sendApiError(res, 400, "RECEIPT_QR_NO_REQUIRED", "Query receiptNo is required");
      }
      const [row] = await db
        .select({ receiptNo: iomsReceipts.receiptNo })
        .from(iomsReceipts)
        .where(eq(iomsReceipts.receiptNo, receiptNo))
        .limit(1);
      if (!row) return sendApiError(res, 404, "RECEIPT_VERIFY_NOT_FOUND", "Receipt not found", { receiptNo });

      const base =
        (process.env.PUBLIC_APP_URL && process.env.PUBLIC_APP_URL.replace(/\/$/, "")) ||
        `${req.protocol}://${req.get("host") || "localhost"}`;
      const verifyUrl = `${base}/verify/${encodeURIComponent(receiptNo)}`;

      const png = await QRCode.toBuffer(verifyUrl, { type: "png", margin: 1, width: 240 });
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "public, max-age=300");
      res.send(png);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to generate QR");
    }
  });

  // List IOMS receipts (filter by yard, revenue_head, date range; scoped to user's yards)
  app.get("/api/ioms/receipts", async (req, res) => {
    try {
      const { yardId, revenueHead, from, to, limit = "100" } = req.query;
      const collectionLocationId =
        typeof req.query.collectionLocationId === "string" ? req.query.collectionLocationId.trim() : "";
      const accountingLocationId =
        typeof req.query.accountingLocationId === "string" ? req.query.accountingLocationId.trim() : "";
      const conditions = [];
      const scopedIds = req.scopedLocationIds;
      if (scopedIds && scopedIds.length > 0 && !req.headOfficeCentralBypass) {
        conditions.push(
          or(
            inArray(iomsReceipts.yardId, scopedIds),
            inArray(iomsReceipts.collectionLocationId, scopedIds),
            inArray(iomsReceipts.accountingLocationId, scopedIds),
          )!,
        );
      }
      if (yardId && typeof yardId === "string") conditions.push(eq(iomsReceipts.yardId, yardId));
      if (collectionLocationId) conditions.push(eq(iomsReceipts.collectionLocationId, collectionLocationId));
      if (accountingLocationId) conditions.push(eq(iomsReceipts.accountingLocationId, accountingLocationId));
      if (revenueHead && typeof revenueHead === "string")
        conditions.push(eq(iomsReceipts.revenueHead, revenueHead));
      if (from && typeof from === "string")
        conditions.push(sql`${iomsReceipts.createdAt} >= ${from}`);
      if (to && typeof to === "string")
        conditions.push(sql`${iomsReceipts.createdAt} <= ${to}`);
      const base = db
        .select()
        .from(iomsReceipts)
        .orderBy(desc(iomsReceipts.createdAt))
        .limit(Math.min(Number(limit) || 100, 500));
      const list = conditions.length > 0 ? await base.where(and(...conditions)) : await base;
      const withPayer = await attachPayerDisplayNames(list);
      const enriched = await applyManualReceiptPostingHeads(await attachCreatedByDisplayNames(withPayer));
      const m03InvoiceIds = Array.from(
        new Set(
          enriched
            .filter((r) => (r.sourceModule ?? "").trim() === "M-03" && (r.sourceRecordId ?? "").trim())
            .map((r) => String(r.sourceRecordId).trim()),
        ),
      );
      if (m03InvoiceIds.length === 0) {
        const withLicence = await attachReceiptLicenceNos(
          enriched.map((r) => ({
            ...r,
            createdByName: r.createdByDisplayName,
          })),
        );
        res.json(await withReceiptGeneratedAt(withLicence));
        return;
      }
      const invRows = await db
        .select({
          id: rentInvoices.id,
          invoiceNo: rentInvoices.invoiceNo,
          periodMonth: rentInvoices.periodMonth,
          rentAmount: rentInvoices.rentAmount,
          cgst: rentInvoices.cgst,
          sgst: rentInvoices.sgst,
          totalAmount: rentInvoices.totalAmount,
        })
        .from(rentInvoices)
        .where(inArray(rentInvoices.id, m03InvoiceIds));
      const invById = new Map(invRows.map((x) => [x.id, x]));
      const { buildInvoiceGstMap, withResolvedM03ReceiptGst } = await import("./m03-receipt-gst-display");
      const gstById = buildInvoiceGstMap(invRows);
      const withM03 = enriched.map((r) => {
        let base = { ...r, createdByName: r.createdByDisplayName };
        if ((r.sourceModule ?? "").trim() !== "M-03" || !(r.sourceRecordId ?? "").trim()) return base;
        const invId = String(r.sourceRecordId).trim();
        const inv = invById.get(invId);
        if (!inv) return base;
        base = withResolvedM03ReceiptGst(base, gstById.get(invId) ?? null);
        return {
          ...base,
          sourceInvoiceNo: inv.invoiceNo ?? null,
          sourceInvoicePeriodMonth: inv.periodMonth ?? null,
        };
      });
      res.json(await withReceiptGeneratedAt(await attachReceiptLicenceNos(withM03)));
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch receipts");
    }
  });

  // US-M05-002: cash-in-hand — delegates to §8.4 register (see /api/ioms/receipt-deposits/cash-in-hand)
  app.get("/api/ioms/receipts/dashboard/cash-in-hand", async (req, res) => {
    try {
      const yardId = String(req.query.yardId ?? "").trim();
      const { resolveCashInHandYardIds, CashInHandYardAccessError } = await import(
        "./receipt-deposit-location-scope"
      );
      let yardIds: string[];
      try {
        yardIds = await resolveCashInHandYardIds(req, yardId || undefined);
      } catch (e) {
        if (e instanceof CashInHandYardAccessError) {
          return sendApiError(res, 403, "RECEIPT_YARD_ACCESS_DENIED", "You do not have access to this yard");
        }
        throw e;
      }
      const { computeCashInHandSummary } = await import("./receipt-deposit-service");
      const { getMergedSystemConfig, parseSystemConfigNumber } = await import("./system-config");
      const cfg = await getMergedSystemConfig();
      const maxDays = parseSystemConfigNumber(cfg, "receipt_deposit_carry_forward_days");
      const summary = await computeCashInHandSummary({
        yardIds,
        maxCarryForwardDays: maxDays > 0 ? maxDays : 2,
      });
      res.json(summary);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to compute cash-in-hand dashboard");
    }
  });

  // US-M05-007: yearly summary by revenue head (scoped)
  // Query: financialYear=YYYY-YY (optional; defaults current FY)
  app.get("/api/ioms/receipts/summary/yearly", async (req, res) => {
    try {
      const fy = String(req.query.financialYear ?? "").trim();
      const fyNorm = fy && /^\d{4}-\d{2}$/.test(fy) ? fy : null;
      const scopedIds = req.scopedLocationIds;
      const whereParts = [inArray(iomsReceipts.status, ["Paid", "Reconciled"])];
      if (scopedIds && scopedIds.length > 0) whereParts.push(inArray(iomsReceipts.yardId, scopedIds));
      // receiptNo format includes FY segment: GAPLMB/LOC/FY/HEAD/NNNN
      if (fyNorm) whereParts.push(sql`${iomsReceipts.receiptNo} like ${`%/${fyNorm}/%`}`);

      const rows = await db
        .select({
          revenueHead: iomsReceipts.revenueHead,
          total: sql<number>`coalesce(sum(${iomsReceipts.totalAmount}), 0)`,
          count: sql<number>`count(*)::int`,
        })
        .from(iomsReceipts)
        .where(and(...whereParts))
        .groupBy(iomsReceipts.revenueHead)
        .orderBy(iomsReceipts.revenueHead);

      const grandTotal = rows.reduce((s, r) => s + (Number(r.total ?? 0) || 0), 0);
      res.json({
        financialYear: fyNorm,
        count: rows.reduce((s, r) => s + (Number(r.count ?? 0) || 0), 0),
        grandTotal: Math.round(grandTotal * 100) / 100,
        rows: rows.map((r) => ({ ...r, total: Math.round((Number(r.total ?? 0) || 0) * 100) / 100 })),
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to compute yearly receipt summary");
    }
  });

  // Public verify by receipt number (no auth) — must be before /:id
  app.get("/api/ioms/receipts/verify/:receiptNo", async (req, res) => {
    try {
      const receiptNo = decodeURIComponent(String(req.params.receiptNo));
      const [row] = await db
        .select()
        .from(iomsReceipts)
        .where(eq(iomsReceipts.receiptNo, receiptNo));
      if (!row) return sendApiError(res, 404, "RECEIPT_VERIFY_NOT_FOUND", "Receipt not found", { receiptNo });
      let revenueHead = row.revenueHead;
      if (isM05ConsolidatedReceipt(row)) {
        revenueHead = "Consolidated";
      } else if (String(row.sourceModule ?? "").trim() === "M-05-MANUAL" && row.manualReceiptTypeId) {
        const [mrt] = await db
          .select({ ledgerName: manualReceiptTypes.ledgerName })
          .from(manualReceiptTypes)
          .where(eq(manualReceiptTypes.id, row.manualReceiptTypeId))
          .limit(1);
        if (mrt?.ledgerName?.trim()) revenueHead = mrt.ledgerName.trim();
      }
      const cancelled = row.status === "Cancelled" || row.cancellationStatus === "Cancelled";
      if (cancelled) {
        const { writeCancellationLog } = await import("./receipt-cancellation-service");
        await writeCancellationLog({
          receiptId: row.id,
          requestId: row.cancellationRequestId,
          action: "CancelledReceiptVerified",
          remark: row.cancellationRef ?? row.receiptNo,
          ip: getRequestClientIp(req),
        }).catch(() => {});
      }
      res.json({
        receiptNo: row.receiptNo,
        amount: row.amount,
        totalAmount: row.totalAmount,
        revenueHead,
        paymentMode: row.paymentMode,
        status: cancelled ? "CANCELLED" : row.status,
        createdAt: row.createdAt,
        generatedAt: await resolveReceiptGeneratedAt(row),
        cancelled,
        cancellationDate: cancelled ? String(row.cancelledAt ?? "").slice(0, 10) : null,
        cancellationRef: cancelled ? row.cancellationRef : null,
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to verify receipt");
    }
  });

  // Server-generated receipt PDF (auth) — before /:id so "pdf" is not parsed as id
  app.get("/api/ioms/receipts/:id/pdf", async (req, res) => {
    try {
      const copy = String(req.query.copy ?? "").trim().toLowerCase(); // duplicate
      const [row] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, String(req.params.id)));
      if (!row) return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      const scopedIds = req.scopedLocationIds;
      const locIds = [
        row.yardId,
        row.collectionLocationId,
        row.accountingLocationId,
        row.activeLoginLocationId,
      ].filter((x): x is string => Boolean(x));
      if (
        scopedIds &&
        scopedIds.length > 0 &&
        !locIds.some((id) => scopedIds.includes(id)) &&
        !req.headOfficeCentralBypass
      ) {
        return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }
      const isDuplicate = copy === "duplicate";
      if (isDuplicate) {
        const roles = req.user?.roles?.map((r) => r.tier) ?? [];
        const allowed = roles.includes("DV") || roles.includes("DA") || roles.includes("ADMIN");
        if (!allowed) {
          return sendApiError(res, 403, "RECEIPT_DUPLICATE_DENIED", "Only DV/DA/Admin can print authorised duplicate receipts.");
        }
      }
      const collectionId = row.collectionLocationId || row.yardId;
      const [yard] = await db
        .select({ name: yards.name })
        .from(yards)
        .where(eq(yards.id, collectionId))
        .limit(1);
      const verifyBase =
        (process.env.PUBLIC_APP_URL && process.env.PUBLIC_APP_URL.replace(/\/$/, "")) ||
        `${req.protocol}://${req.get("host") || "localhost"}`;
      let arrearsDisclosure: RentReceiptArrearsDisclosure | null = null;
      try {
        arrearsDisclosure = await getM03RentReceiptArrearsDisclosure(row);
      } catch (e) {
        console.warn("IOMS receipt PDF: arrears disclosure skipped", req.params.id, e);
      }
      const pdf = await buildIomsReceiptPdf({
        receipt: row,
        yardName: yard?.name ?? null,
        verifyBaseUrl: verifyBase,
        arrearsDisclosure,
        duplicateLabel: isDuplicate ? "DUPLICATE" : null,
      });
      const safeName = row.receiptNo.replace(/[^\w.-]+/g, "_");
      const inline = req.query.inline === "1" || req.query.inline === "true";
      if (row.status === "Cancelled" || row.cancellationStatus === "Cancelled") {
        const { writeCancellationLog } = await import("./receipt-cancellation-service");
        await writeCancellationLog({
          receiptId: row.id,
          requestId: row.cancellationRequestId,
          action: inline ? "CancelledReceiptViewed" : "CancelledReceiptExported",
          actor: req.user
            ? { userId: req.user.id, loginId: req.user.email, designation: req.user.name }
            : null,
          remark: row.cancellationRef ?? row.receiptNo,
          ip: getRequestClientIp(req),
        }).catch(() => {});
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${inline ? "inline" : "attachment"}; filename="receipt-${safeName}.pdf"`,
      );
      res.send(pdf);
    } catch (e) {
      console.error("IOMS receipt PDF failed", req.params.id, e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to generate receipt PDF");
    }
  });

  // Reconciliation: gateway log vs receipts (scoped to user's yards) — MUST be before /:id so "reconciliation" is not captured as an id
  app.get("/api/ioms/receipts/reconciliation", async (req, res) => {
    try {
      const scopedIds = req.scopedLocationIds;
      const receiptWhere = scopedIds && scopedIds.length > 0 ? inArray(iomsReceipts.yardId, scopedIds) : undefined;
      const [gatewayLogs, receipts] = await Promise.all([
        db.select().from(paymentGatewayLog).orderBy(desc(paymentGatewayLog.createdAt)).limit(200),
        receiptWhere
          ? db.select().from(iomsReceipts).where(receiptWhere).orderBy(desc(iomsReceipts.createdAt)).limit(200)
          : db.select().from(iomsReceipts).orderBy(desc(iomsReceipts.createdAt)).limit(200),
      ]);
      const receiptMap = new Map(receipts.map((r) => [r.id, r]));
      const matched: { logId: string; receiptId: string }[] = [];
      const unmatchedLogs: typeof gatewayLogs = [];
      for (const log of gatewayLogs) {
        const rec = receiptMap.get(log.receiptId);
        if (rec && rec.status === "Paid") matched.push({ logId: log.id, receiptId: log.receiptId });
        else unmatchedLogs.push(log);
      }
      res.json({
        gatewayLogCount: gatewayLogs.length,
        receiptCount: receipts.length,
        matched,
        unmatchedLogs: unmatchedLogs.slice(0, 50),
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch reconciliation data");
    }
  });

  // Get one receipt by id (scoped to user's yards)
  app.get("/api/ioms/receipts/:id", async (req, res) => {
    try {
      const [row] = await db
        .select()
        .from(iomsReceipts)
        .where(eq(iomsReceipts.id, req.params.id));
      if (!row) return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      const scopedIds = req.scopedLocationIds;
      if (scopedIds && scopedIds.length > 0 && !scopedIds.includes(row.yardId)) {
        return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }
      const rentArrearsDisclosure = await getM03RentReceiptArrearsDisclosure(row);
      const [withPayer] = await attachPayerDisplayNames([row]);
      const [enriched] = await attachCreatedByDisplayNames([withPayer]);
      let payload: Record<string, unknown> = rentArrearsDisclosure
        ? { ...enriched, rentArrearsDisclosure, createdByName: enriched.createdByDisplayName }
        : { ...enriched, createdByName: enriched.createdByDisplayName };
      const sourceRecordId = String(row.sourceRecordId ?? "").trim();
      const sourceModule = String(row.sourceModule ?? "").trim();
      const isM03Linked = sourceModule === "M-03" && Boolean(sourceRecordId);
      if (isM03Linked) {
        const [inv] = await db
          .select({
            invoiceNo: rentInvoices.invoiceNo,
            periodMonth: rentInvoices.periodMonth,
            allotmentId: rentInvoices.allotmentId,
            allotmentKind: rentInvoices.allotmentKind,
            assetId: rentInvoices.assetId,
            rentAmount: rentInvoices.rentAmount,
            cgst: rentInvoices.cgst,
            sgst: rentInvoices.sgst,
            totalAmount: rentInvoices.totalAmount,
          })
          .from(rentInvoices)
          .where(eq(rentInvoices.id, sourceRecordId))
          .limit(1);
        if (inv) {
          const { invoiceGstSnapshot, withResolvedM03ReceiptGst } = await import("./m03-receipt-gst-display");
          const resolvedRow = withResolvedM03ReceiptGst(row, invoiceGstSnapshot(inv));
          payload = {
            ...payload,
            amount: resolvedRow.amount,
            cgst: resolvedRow.cgst,
            sgst: resolvedRow.sgst,
          };
          const rh = String(row.revenueHead ?? "").trim();
          const enrich: Record<string, unknown> = {
            sourceInvoiceNo: inv.invoiceNo ?? null,
            sourceInvoicePeriodMonth: inv.periodMonth ?? null,
          };
          if (rh === "Rent" || rh === "GSTInvoice" || rh === "RentArrearsInterest") {
            enrich.allotmentReferenceNo = await resolveRentFormalAllotmentRefNo(inv);
          }
          payload = { ...payload, ...enrich };
        }
      }
      const manualTypeId = String(row.manualReceiptTypeId ?? "").trim();
      if (manualTypeId) {
        const [mrt] = await db
          .select({
            ledgerName: manualReceiptTypes.ledgerName,
            payeeRule: manualReceiptTypes.payeeRule,
            tallyLedgerName: tallyLedgers.ledgerName,
          })
          .from(manualReceiptTypes)
          .leftJoin(tallyLedgers, eq(manualReceiptTypes.tallyLedgerId, tallyLedgers.id))
          .where(eq(manualReceiptTypes.id, manualTypeId))
          .limit(1);
        if (mrt) {
          const postingHead = mrt.ledgerName.trim();
          const consolidated = isM05ConsolidatedReceipt(row);
          payload = {
            ...payload,
            manualReceiptTypeLedgerName: mrt.ledgerName,
            manualReceiptPayeeRule: mrt.payeeRule,
            manualTallyLedgerName: mrt.tallyLedgerName ?? null,
            ...(String(row.sourceModule ?? "").trim() === "M-05-MANUAL" && postingHead && !consolidated
              ? { revenueHead: postingHead }
              : {}),
            ...(consolidated ? { revenueHead: "Consolidated" } : {}),
          };
        }
      } else if (isM05ConsolidatedReceipt(row)) {
        payload = { ...payload, revenueHead: "Consolidated" };
      }
      const depositCtx = await getReceiptDepositContext(row);
      payload = {
        ...payload,
        depositStatus: row.depositStatus ?? null,
        depositDeferredUntil: row.depositDeferredUntil ?? null,
        ...depositCtx,
      };
      const [withLicence] = await attachReceiptLicenceNos([row]);
      res.json({
        ...payload,
        licenceNo: withLicence.licenceNo,
        generatedAt: await resolveReceiptGeneratedAt(row),
      });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to fetch receipt");
    }
  });

  // Internal create (for other modules) — require body; yardId must be in user's scope
  app.post("/api/ioms/receipts", async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const yardId = body.yardId as string;
      const revenueHead = body.revenueHead as string;
      const amount = Number(body.amount);
      if (!yardId || !revenueHead || !Number.isFinite(amount) || amount < 0) {
        return sendApiError(res, 400, "RECEIPT_CREATE_FIELDS_REQUIRED", "yardId, revenueHead, amount (number) required");
      }
      assertPhase1PaymentMode(String(body.paymentMode ?? "Cash"));
      const scopedIds = req.scopedLocationIds;
      if (scopedIds && scopedIds.length > 0 && !scopedIds.includes(yardId)) {
        return sendApiError(res, 403, "RECEIPT_YARD_ACCESS_DENIED", "You do not have access to this yard");
      }
      const createdBy = (req.user?.id as string) ?? (body.createdBy as string) ?? "system";
      const payerType = body.payerType as string | undefined;
      const payerRefId = body.payerRefId as string | undefined;
      let cgst = body.cgst != null ? Number(body.cgst) : undefined;
      let sgst = body.sgst != null ? Number(body.sgst) : undefined;
      if (payerType === "TenantLicence" && payerRefId && (await tenantLicenceIsGstExempt(payerRefId))) {
        cgst = 0;
        sgst = 0;
      }
      let unifiedEntityId: string | null | undefined;
      if (body.unifiedEntityId !== undefined && body.unifiedEntityId !== null && String(body.unifiedEntityId).trim()) {
        const t = String(body.unifiedEntityId).trim();
        if (!parseUnifiedEntityId(t)) {
          return sendApiError(res, 400, "RECEIPT_UNIFIED_ENTITY_ID_INVALID", "unifiedEntityId must be TA:<id> | TB:<id> | AH:<id>");
        }
        unifiedEntityId = t;
      }
      const result = await createIomsReceipt({
        req,
        yardId,
        revenueHead,
        payerName: body.payerName as string | undefined,
        payerType,
        payerRefId,
        amount,
        cgst,
        sgst,
        paymentMode: (body.paymentMode as string) ?? "Cash",
        sourceModule: body.sourceModule as string | undefined,
        sourceRecordId: body.sourceRecordId as string | undefined,
        unifiedEntityId,
        createdBy,
      });
      const [row] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, result.id));
      if (row) writeAuditLog(req, { module: "Receipts", action: "Create", recordId: result.id, afterValue: row }).catch((e) => console.error("Audit log failed:", e));
      res.status(201).json(result);
    } catch (e: unknown) {
      if (e instanceof ReceiptPaymentModeError) {
        return sendApiError(res, 400, "RECEIPT_PAYMENT_MODE_INVALID", e.message);
      }
      if (e instanceof ReceiptUnifiedEntityIdError) {
        return sendApiError(res, 400, "RECEIPT_UNIFIED_ENTITY_ID_INVALID", e.message);
      }
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to create receipt");
    }
  });

  // Mark receipt as Paid (e.g. after gateway callback)
  app.patch("/api/ioms/receipts/:id", async (req, res) => {
    try {
      const id = req.params.id;
      const [existing] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, id));
      if (!existing) return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      if (
        existing.status === "Cancelled" ||
        existing.cancellationStatus === "CancellationInProgress" ||
        existing.cancellationStatus === "Cancelled"
      ) {
        return sendApiError(
          res,
          400,
          "RECEIPT_CANCELLATION_LOCKED",
          "This receipt is locked or cancelled and cannot be edited or adjusted.",
        );
      }
      const scopedIds = req.scopedLocationIds;
      if (scopedIds && scopedIds.length > 0 && !scopedIds.includes(existing.yardId)) {
        return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }
      const body = req.body as Record<string, unknown>;
      const status = body.status as string;
      const gatewayRef = body.gatewayRef as string | undefined;
      const dishonourReason =
        typeof body.dishonourReason === "string" && body.dishonourReason.trim()
          ? body.dishonourReason.trim()
          : undefined;
      if (status !== "Paid" && status !== "Failed" && status !== "Reconciled" && status !== "Reversed") {
        return sendApiError(
          res,
          400,
          "RECEIPT_STATUS_INVALID",
          "status must be Paid, Failed, Reconciled, or Reversed",
        );
      }
      if (status === "Reversed") {
        const mode = String(existing.paymentMode ?? "");
        if (mode !== "Cheque" && mode !== "DD") {
          return sendApiError(
            res,
            400,
            "RECEIPT_CHEQUE_DISHONOUR_INVALID",
            "Only Cheque or DD receipts can be marked Reversed (dishonour).",
          );
        }
        if (existing.status !== "Paid" && existing.status !== "Reconciled") {
          return sendApiError(
            res,
            400,
            "RECEIPT_CHEQUE_DISHONOUR_INVALID",
            "Receipt must be Paid or Reconciled before dishonour reversal.",
          );
        }
      }
      const { normalizeM03ReceiptGstFields } = await import("./m03-receipt-gst-display");
      const gstNorm = await normalizeM03ReceiptGstFields(existing);
      const gstNeedsPersist =
        Number(existing.cgst ?? 0) < 0.005 &&
        Number(existing.sgst ?? 0) < 0.005 &&
        (gstNorm.cgst >= 0.005 || gstNorm.sgst >= 0.005);

      const becomingPaid =
        (status === "Paid" || status === "Reconciled") &&
        existing.status !== "Paid" &&
        existing.status !== "Reconciled";
      const wasDepositSettled =
        String(existing.depositStatus ?? "") === "DepositSettled" && Boolean(existing.depositId);
      const depositStatusPatch =
        becomingPaid && !existing.depositStatus
          ? { depositStatus: initialDepositStatusForPaymentMode(existing.paymentMode) }
          : status === "Reversed" && wasDepositSettled
            ? { depositStatus: "NotCleared" as const }
            : {};

      await db
        .update(iomsReceipts)
        .set({
          status,
          ...(gatewayRef != null && { gatewayRef }),
          ...(gstNeedsPersist
            ? { amount: gstNorm.amount, cgst: gstNorm.cgst, sgst: gstNorm.sgst }
            : {}),
          ...depositStatusPatch,
        })
        .where(eq(iomsReceipts.id, id));
      const [row] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, id));
      if (!row) return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");

      let rentDepositLedgerNotice: string | undefined;
      if (becomingPaid) {
        const coll = await applyM03ReceiptToRentDepositLedgerWhenSettled(row);
        rentDepositLedgerNotice = coll.messages.filter(Boolean).join(" ");
      }

      if (becomingPaid && row.sourceModule === "M-03") {
        for (const invoiceId of m03InvoiceIdsCoveredByReceipt(row)) {
          await maybeMarkM03InvoicePaidFromSettledReceipts(invoiceId);
        }
      }

      let rentRecomputationNote: string | undefined;
      if (status === "Reversed") {
        if (wasDepositSettled) {
          const dishonourRes = await handleDepositedChequeNotCleared(
            existing,
            typeof body.dishonourDate === "string" ? body.dishonourDate.slice(0, 10) : undefined,
          );
          const hint = await dishonourRecomputationHint(existing);
          rentRecomputationNote = [hint, dishonourRes.ledgerMessage].filter(Boolean).join(" ");
        } else {
          const ledgerRes = await recordChequeDishonourLedgerForM03Receipt(existing);
          await revertM03InvoicesAfterChequeDishonour(existing);
          const hint = await dishonourRecomputationHint(existing);
          rentRecomputationNote = [hint, ledgerRes.message].filter(Boolean).join(" ");
        }
      }

      const afterForAudit =
        status === "Reversed"
          ? {
              ...row,
              ...(dishonourReason ? { dishonourReason } : {}),
              ...(rentRecomputationNote ? { rentRecomputationNote } : {}),
            }
          : row;
      writeAuditLog(req, {
        module: "Receipts",
        action: status === "Reversed" ? "ChequeDishonour" : "Update",
        recordId: id,
        beforeValue: existing,
        afterValue: {
          ...afterForAudit,
          activeLoginLocationId: req.user?.activeLoginLocationId ?? req.session?.activeLoginLocationId ?? null,
        },
      }).catch((e) => console.error("Audit log failed:", e));
      if (status === "Reversed" && rentRecomputationNote) {
        const cfg = await getMergedSystemConfig();
        const bankChargeInr = parseSystemConfigNumber(cfg, "rent_dishonour_bank_charge_inr");
        const bankHint = String(cfg.rent_dishonour_bank_charge_hint ?? "").trim();
        const voucherCreateQuery =
          existing.revenueHead === "Rent" &&
          existing.sourceModule === "M-03" &&
          bankChargeInr > 0 &&
          row.yardId
            ? new URLSearchParams({
                yardId: row.yardId,
                amount: String(bankChargeInr),
                voucherType: "OperationalExpense",
                description: `Bank charge reference after rent receipt dishonour (${row.receiptNo ?? id}); post per finance.`,
              }).toString()
            : "";
        const [enrichedRev] = await attachPayerDisplayNames([row]);
        return res.json({
          ...enrichedRev,
          dishonourReason: dishonourReason ?? null,
          rentRecomputationNote,
          rentDishonourScaffold:
            existing.revenueHead === "Rent" && existing.sourceModule === "M-03"
              ? {
                  bankChargeInr: bankChargeInr > 0 ? bankChargeInr : null,
                  bankChargeHint: bankHint || null,
                  voucherCreateHref: voucherCreateQuery ? `/vouchers/create?${voucherCreateQuery}` : null,
                }
              : undefined,
        });
      }
      const [enrichedPatch] = await attachPayerDisplayNames([row]);
      if (rentDepositLedgerNotice) {
        return res.json({ ...enrichedPatch, rentDepositLedgerNotice });
      }
      res.json(enrichedPatch);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to update receipt");
    }
  });

  // ----- Payment-gateway simulation (auth-protected) -----
  // Real provider webhooks can be wired later; for now this creates a gateway log and allows marking success/failure.
  app.post("/api/ioms/receipts/:id/payments/initiate", async (req, res) => {
    try {
      if (process.env.PAYMENT_GATEWAY_INIT_ENABLED !== "true") {
        return sendApiError(
          res,
          403,
          "RECEIPT_GATEWAY_DISABLED",
          "Phase 1: record payments as Cash, Cheque, or DD. Electronic payment initiation is disabled until the gateway is enabled (set PAYMENT_GATEWAY_INIT_ENABLED=true).",
        );
      }
      const receiptId = req.params.id;
      const { gateway } = (req.body ?? {}) as Record<string, unknown>;

      const [receipt] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, receiptId)).limit(1);
      if (!receipt) return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      const scopedIds = req.scopedLocationIds;
      if (scopedIds && scopedIds.length > 0 && !scopedIds.includes(receipt.yardId)) {
        return sendApiError(res, 404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }

      const gatewayTxnId = nanoid();
      const now = new Date().toISOString();
      await db.insert(paymentGatewayLog).values({
        id: nanoid(),
        receiptId: receipt.id,
        gateway: String(gateway ?? "MockGateway"),
        gatewayTxnId,
        status: "Initiated",
        amount: receipt.totalAmount,
        gatewayResponse: null,
        createdAt: now,
      });

      writeAuditLog(req, {
        module: "Receipts",
        action: "PaymentInitiated",
        recordId: receipt.id,
        afterValue: { receiptId: receipt.id, gateway: String(gateway ?? "MockGateway"), gatewayTxnId },
      }).catch((e) => console.error("Audit log failed:", e));

      res.status(201).json({ gatewayTxnId });
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to initiate payment");
    }
  });

  /** UAT: complete mock payment without HMAC (session auth). Production only if PAYMENT_DEV_CALLBACK_ENABLED=true. */
  app.post("/api/ioms/receipts/:id/payments/dev-simulate-callback", async (req, res) => {
    try {
      if (process.env.PAYMENT_GATEWAY_INIT_ENABLED !== "true") {
        return sendApiError(
          res,
          403,
          "RECEIPT_GATEWAY_DISABLED",
          "Phase 1: electronic payment initiation is disabled until the gateway is enabled (set PAYMENT_GATEWAY_INIT_ENABLED=true).",
        );
      }
      if (!allowAuthenticatedPaymentCallbackSimulate()) {
        return sendApiError(
          res,
          403,
          "PAYMENT_DEV_CALLBACK_DISABLED",
          "Authenticated payment simulate is not allowed in production unless PAYMENT_DEV_CALLBACK_ENABLED=true.",
        );
      }
      const receiptId = req.params.id;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const gatewayTxnId = body.gatewayTxnId != null ? String(body.gatewayTxnId) : "";
      const status = body.status != null ? String(body.status) : "";
      const gatewayRef = body.gatewayRef != null ? String(body.gatewayRef) : undefined;
      if (!gatewayTxnId || !status) {
        return sendApiError(res, 400, "RECEIPT_CALLBACK_FIELDS_REQUIRED", "gatewayTxnId and status are required");
      }

      const result = await applyPaymentGatewayCallback({
        gatewayTxnId,
        status,
        gatewayRef,
        rawBody: body,
        scopedLocationIds: req.scopedLocationIds,
        expectedReceiptId: receiptId,
      });
      if (!result.ok) {
        return sendApiError(res, result.httpStatus, result.code, result.message);
      }

      writeAuditLog(req, {
        module: "Receipts",
        action: "PaymentCallbackSimulated",
        recordId: result.receiptId,
        beforeValue: { receipt: result.receiptBefore, paymentGatewayLog: result.logBefore },
        afterValue: {
          receipt: result.receiptAfter,
          paymentGatewayLog: result.logAfter,
          gatewayTxnId: result.gatewayTxnId,
          status: result.status,
        },
      }).catch((e) => console.error("Audit log failed:", e));

      const [enrichedSim] = await attachPayerDisplayNames([result.receiptAfter]);
      res.json(enrichedSim);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to simulate payment callback");
    }
  });

  app.post("/api/ioms/receipts/payments/callback", async (req, res) => {
    try {
      if (isPaymentWebhookHmacMandatory() && !process.env.PAYMENT_WEBHOOK_HMAC_SECRET?.trim()) {
        return sendApiError(
          res,
          503,
          "PAYMENT_WEBHOOK_HMAC_NOT_CONFIGURED",
          "PAYMENT_WEBHOOK_REQUIRE_HMAC is true but PAYMENT_WEBHOOK_HMAC_SECRET is not set.",
        );
      }
      const hmac = verifyPaymentWebhookHmac(req as Request & { rawBody?: Buffer });
      if (!hmac.ok) {
        return sendApiError(res, 401, "PAYMENT_WEBHOOK_HMAC_INVALID", hmac.reason);
      }
      const body = req.body as Record<string, unknown>;
      const gatewayTxnId = body.gatewayTxnId ? String(body.gatewayTxnId) : null;
      const status = body.status ? String(body.status) : null; // Paid | Failed | Reconciled
      const gatewayRef = body.gatewayRef ? String(body.gatewayRef) : undefined;

      if (!gatewayTxnId || !status) {
        return sendApiError(res, 400, "RECEIPT_CALLBACK_FIELDS_REQUIRED", "gatewayTxnId and status are required");
      }

      const result = await applyPaymentGatewayCallback({
        gatewayTxnId,
        status,
        gatewayRef,
        rawBody: body,
        scopedLocationIds: req.scopedLocationIds,
      });
      if (!result.ok) {
        return sendApiError(res, result.httpStatus, result.code, result.message);
      }

      writeAuditLogSystem(
        {
          module: "Receipts",
          action: "PaymentCallback",
          recordId: result.receiptId,
          beforeValue: { receipt: result.receiptBefore, paymentGatewayLog: result.logBefore },
          afterValue: {
            receipt: result.receiptAfter,
            paymentGatewayLog: result.logAfter,
            actor: "payment_webhook",
            gatewayTxnId: result.gatewayTxnId,
            status: result.status,
          },
        },
        { ip: getRequestClientIp(req) },
      ).catch((e) => console.error("Audit log failed:", e));

      const [enrichedCb] = await attachPayerDisplayNames([result.receiptAfter]);
      res.json(enrichedCb);
    } catch (e) {
      console.error(e);
      sendApiError(res, 500, "INTERNAL_ERROR", "Failed to process callback");
    }
  });
}
