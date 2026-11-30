/**
 * M-04 Market Fee advance ledger: balance summaries, MFD/MFR/MFA refs,
 * and refund breakdown payload for receipt PDFs.
 */
import { asc, eq } from "drizzle-orm";
import { iomsRevenueHeadLedgerMap, marketFeeLedger } from "@shared/db-schema";
import { db } from "./db";

export const MARKET_FEE_ADVANCE_DEPOSIT_HEAD = "MarketFeeAdvanceDeposit";
export const MARKET_FEE_ADVANCE_REFUND_HEAD = "MarketFeeAdvanceRefund";
export const MARKET_FEE_ADVANCE_ADJUSTMENT_HEAD = "MarketFeeAdvanceAdjustment";
export const INDIVIDUAL_DEPOSIT_MF_LABEL = "Individual Deposit (Market Fee)";

export const MFR_BREAKDOWN_KIND = "market_fee_advance_refund" as const;

export type MarketFeeAdvanceSummary = {
  deposited: number;
  adjusted: number;
  refunded: number;
  available: number;
  refundCount: number;
};

export type MfrBreakdown = {
  kind: typeof MFR_BREAKDOWN_KIND;
  totalDeposited: number;
  totalAdjusted: number;
  balanceBefore: number;
  refundAmount: number;
  balanceAfter: number;
  againstDepositReceiptNo?: string | null;
  againstDepositReceiptDate?: string | null;
  againstDepositShortRef?: string | null;
};

const MFA_SOURCE_RE = /^MFA\/(\d{4})::(.+)$/i;

export function roundInr2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** GAPLMB/Y-PON/2026-27/MFD/0001 → MFD/0001 */
export function shortHeadSeqFromReceiptNo(receiptNo: string | null | undefined): string {
  const raw = String(receiptNo ?? "").trim();
  if (!raw) return "";
  const parts = raw.split("/").filter(Boolean);
  if (parts.length >= 2) {
    const head = parts[parts.length - 2]!;
    const seq = parts[parts.length - 1]!;
    if (/^[A-Z0-9]+$/i.test(head) && /^\d+$/.test(seq)) return `${head.toUpperCase()}/${seq}`;
  }
  return raw;
}

export function buildMfaSourceRecordId(mfaShortRef: string, purchaseOrTxId: string): string {
  const ref = String(mfaShortRef ?? "").trim().toUpperCase();
  const id = String(purchaseOrTxId ?? "").trim();
  return `${ref}::${id}`;
}

export function parseMfaSourceRecordId(
  sourceRecordId: string | null | undefined,
): { mfaRef: string; purchaseId: string } | null {
  const s = String(sourceRecordId ?? "").trim();
  const m = MFA_SOURCE_RE.exec(s);
  if (!m) return null;
  return { mfaRef: `MFA/${m[1]}`, purchaseId: m[2]! };
}

export function purchaseIdFromAdjustmentSource(sourceRecordId: string | null | undefined): string {
  const parsed = parseMfaSourceRecordId(sourceRecordId);
  if (parsed) return parsed.purchaseId;
  return String(sourceRecordId ?? "").trim();
}

export function buildMfrBreakdownJson(b: MfrBreakdown): string {
  return JSON.stringify(b);
}

export function parseMfrBreakdown(raw: string | null | undefined): MfrBreakdown | null {
  if (raw == null || String(raw).trim() === "") return null;
  try {
    const o = JSON.parse(String(raw)) as Partial<MfrBreakdown>;
    if (o?.kind !== MFR_BREAKDOWN_KIND) return null;
    return {
      kind: MFR_BREAKDOWN_KIND,
      totalDeposited: roundInr2(Number(o.totalDeposited ?? 0)),
      totalAdjusted: roundInr2(Number(o.totalAdjusted ?? 0)),
      balanceBefore: roundInr2(Number(o.balanceBefore ?? 0)),
      refundAmount: roundInr2(Number(o.refundAmount ?? 0)),
      balanceAfter: roundInr2(Number(o.balanceAfter ?? 0)),
      againstDepositReceiptNo: o.againstDepositReceiptNo ?? null,
      againstDepositReceiptDate: o.againstDepositReceiptDate ?? null,
      againstDepositShortRef: o.againstDepositShortRef ?? null,
    };
  } catch {
    return null;
  }
}

export async function getMarketFeeAdvanceBalance(traderLicenceId: string): Promise<number> {
  const rows = await db
    .select({ amountInr: marketFeeLedger.amountInr })
    .from(marketFeeLedger)
    .where(eq(marketFeeLedger.traderLicenceId, traderLicenceId));
  return roundInr2(rows.reduce((s, r) => s + Number(r.amountInr ?? 0), 0));
}

export async function getMarketFeeAdvanceSummary(traderLicenceId: string): Promise<MarketFeeAdvanceSummary> {
  const rows = await db
    .select({
      entryType: marketFeeLedger.entryType,
      amountInr: marketFeeLedger.amountInr,
    })
    .from(marketFeeLedger)
    .where(eq(marketFeeLedger.traderLicenceId, traderLicenceId));

  let deposited = 0;
  let adjusted = 0;
  let refunded = 0;
  let refundCount = 0;
  for (const r of rows) {
    const amt = Number(r.amountInr ?? 0) || 0;
    const t = String(r.entryType ?? "");
    if (t === "Deposit") deposited += amt;
    else if (t === "Adjustment") adjusted += Math.abs(amt);
    else if (t === "Refund") {
      refunded += Math.abs(amt);
      refundCount += 1;
    }
  }
  deposited = roundInr2(deposited);
  adjusted = roundInr2(adjusted);
  refunded = roundInr2(refunded);
  return {
    deposited,
    adjusted,
    refunded,
    available: roundInr2(deposited - adjusted - refunded),
    refundCount,
  };
}

/** Allocate next MFA/NNNN short ref for a yard (sequence only — no receipt row). */
export async function allocateMfaShortRef(yardId: string): Promise<string> {
  const { generateNextReceiptNo } = await import("./routes-receipts-ioms");
  const full = await generateNextReceiptNo(yardId, MARKET_FEE_ADVANCE_ADJUSTMENT_HEAD);
  return shortHeadSeqFromReceiptNo(full) || "MFA/0001";
}

/** Ensure MFD/MFR map to Individual Deposit (Market Fee) for Tally export. */
export async function ensureMarketFeeAdvanceTallyMaps(): Promise<void> {
  for (const revenueHead of [MARKET_FEE_ADVANCE_DEPOSIT_HEAD, MARKET_FEE_ADVANCE_REFUND_HEAD] as const) {
    await db
      .insert(iomsRevenueHeadLedgerMap)
      .values({ revenueHead, tallyLedgerId: "tl_ind_mf" })
      .onConflictDoUpdate({
        target: iomsRevenueHeadLedgerMap.revenueHead,
        set: { tallyLedgerId: "tl_ind_mf" },
      });
  }
}

export function tallyHeadLabelForEntry(args: {
  entryType: string;
  paymentMode?: string | null;
}): string {
  const t = String(args.entryType ?? "");
  if (t === "Deposit") {
    const mode = String(args.paymentMode ?? "Cash").trim() || "Cash";
    return `${mode} → ${INDIVIDUAL_DEPOSIT_MF_LABEL}`;
  }
  if (t === "Adjustment") return `${INDIVIDUAL_DEPOSIT_MF_LABEL} → Market Fee`;
  if (t === "Refund") {
    const mode = String(args.paymentMode ?? "Cash").trim() || "Cash";
    return `${INDIVIDUAL_DEPOSIT_MF_LABEL} → ${mode}`;
  }
  return INDIVIDUAL_DEPOSIT_MF_LABEL;
}

/** Chronological entries with running balance (oldest → newest). */
export async function listMarketFeeAdvanceEntriesAsc(traderLicenceId: string) {
  return db
    .select()
    .from(marketFeeLedger)
    .where(eq(marketFeeLedger.traderLicenceId, traderLicenceId))
    .orderBy(asc(marketFeeLedger.createdAt), asc(marketFeeLedger.id));
}
