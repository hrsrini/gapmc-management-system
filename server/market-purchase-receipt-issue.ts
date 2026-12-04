/**
 * M-04: Issue MarketFee receipt when a purchase transaction becomes effective (Approved).
 * Commodity counter entries use immediate submission — no DV/DA workflow.
 * When advance covers the fee, posts Adjustment with MFA/NNNN and moves hold from
 * Individual Deposit (Market Fee) to Market Fee.
 */
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "./db";
import { iomsReceipts, marketFeeLedger, purchaseTransactions, traderLicences } from "@shared/db-schema";
import { createIomsReceipt } from "./routes-receipts-ioms";
import { unifiedEntityIdFromTrackA } from "@shared/unified-entity-id";
import { applyInvoiceNearestRupeeRounding } from "@shared/invoice-rounding";
import {
  allocateMfaShortRef,
  buildMfaSourceRecordId,
  getMarketFeeAdvanceBalance,
  roundInr2,
} from "./market-fee-advance-ledger";

async function applyAdvanceAdjustmentIfNeeded(args: {
  purchaseId: string;
  traderLicenceId: string;
  yardId: string;
  entryDate: string;
  feeRounded: number;
  receiptId: string;
  createdBy: string;
}): Promise<boolean> {
  if (args.feeRounded <= 0) return false;

  const [existingAdj] = await db
    .select({ id: marketFeeLedger.id })
    .from(marketFeeLedger)
    .where(
      and(eq(marketFeeLedger.receiptId, args.receiptId), eq(marketFeeLedger.entryType, "Adjustment")),
    )
    .limit(1);
  if (existingAdj) return true;

  const advBal = await getMarketFeeAdvanceBalance(args.traderLicenceId);
  if (advBal < args.feeRounded - 0.01) return false;

  const mfaRef = await allocateMfaShortRef(args.yardId);
  await db.insert(marketFeeLedger).values({
    id: nanoid(),
    traderLicenceId: args.traderLicenceId,
    yardId: args.yardId,
    entryDate: args.entryDate,
    entryType: "Adjustment",
    amountInr: roundInr2(-args.feeRounded),
    receiptId: args.receiptId,
    sourceModule: "M-04",
    sourceRecordId: buildMfaSourceRecordId(mfaRef, args.purchaseId),
    createdBy: args.createdBy,
    createdAt: new Date().toISOString(),
  });
  await db
    .update(iomsReceipts)
    .set({
      status: "Paid",
      gatewayRef: "AdvanceAdjust",
      narration: "Amount adjusted against Individual Deposit (Market Fee).",
    })
    .where(eq(iomsReceipts.id, args.receiptId));
  return true;
}

export async function issueMarketFeeReceiptForPurchaseTransaction(args: {
  purchaseId: string;
  createdBy: string;
  req?: import("express").Request | null;
}): Promise<{ receiptId: string | null }> {
  const [responseRow] = await db
    .select()
    .from(purchaseTransactions)
    .where(eq(purchaseTransactions.id, args.purchaseId))
    .limit(1);
  if (!responseRow) return { receiptId: null };

  const shouldCreateReceipt =
    (responseRow.receiptId == null || responseRow.receiptId === "") &&
    responseRow.marketFeeAmount != null &&
    Number(responseRow.marketFeeAmount) >= 0;

  if (!shouldCreateReceipt && responseRow.receiptId) {
    // Receipt already linked — still try to backfill a missing advance adjustment.
    const feeRounded = applyInvoiceNearestRupeeRounding(Number(responseRow.marketFeeAmount ?? 0) || 0).finalAmount;
    await applyAdvanceAdjustmentIfNeeded({
      purchaseId: String(responseRow.id),
      traderLicenceId: String(responseRow.traderLicenceId),
      yardId: String(responseRow.yardId),
      entryDate: String(responseRow.transactionDate).slice(0, 10),
      feeRounded,
      receiptId: String(responseRow.receiptId),
      createdBy: args.createdBy,
    });
    return { receiptId: responseRow.receiptId };
  }

  if (!shouldCreateReceipt) {
    return { receiptId: responseRow.receiptId ?? null };
  }

  const [existingReceipt] = await db
    .select()
    .from(iomsReceipts)
    .where(and(eq(iomsReceipts.sourceModule, "M-04"), eq(iomsReceipts.sourceRecordId, responseRow.id)))
    .limit(1);

  let receiptRow = existingReceipt ?? null;
  const feeDue = Number(responseRow.marketFeeAmount ?? 0) || 0;
  const feeRounded = applyInvoiceNearestRupeeRounding(feeDue).finalAmount;
  const entryDate = String(responseRow.transactionDate).slice(0, 10);

  if (!receiptRow) {
    const [licence] = await db
      .select()
      .from(traderLicences)
      .where(eq(traderLicences.id, responseRow.traderLicenceId))
      .limit(1);
    const snapName =
      responseRow.traderFirmNameSnapshot != null && String(responseRow.traderFirmNameSnapshot).trim() !== ""
        ? String(responseRow.traderFirmNameSnapshot).trim()
        : null;

    const created = await createIomsReceipt({
      req: args.req ?? null,
      yardId: responseRow.yardId,
      originalTransactionLocationId: responseRow.yardId,
      revenueHead: "MarketFee",
      payerName: licence?.firmName ?? snapName ?? responseRow.traderLicenceId,
      payerType: "TraderLicence",
      payerRefId: responseRow.traderLicenceId,
      isGracePeriod: Boolean((responseRow as { isGracePeriod?: boolean | null }).isGracePeriod),
      amount: feeRounded,
      paymentMode: "Cash",
      sourceModule: "M-04",
      sourceRecordId: responseRow.id,
      unifiedEntityId: unifiedEntityIdFromTrackA(responseRow.traderLicenceId),
      createdBy: args.createdBy,
      paymentDateYmd: entryDate,
    });

    const [createdRow] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, created.id)).limit(1);
    receiptRow = createdRow ?? null;
  }

  if (receiptRow?.id) {
    const adjusted = await applyAdvanceAdjustmentIfNeeded({
      purchaseId: String(responseRow.id),
      traderLicenceId: String(responseRow.traderLicenceId),
      yardId: String(responseRow.yardId),
      entryDate,
      feeRounded,
      receiptId: receiptRow.id,
      createdBy: args.createdBy,
    });
    if (!adjusted && String(receiptRow.status) !== "Paid") {
      await db.update(iomsReceipts).set({ status: "Paid" }).where(eq(iomsReceipts.id, receiptRow.id));
    }
    const [fresh] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, receiptRow.id)).limit(1);
    receiptRow = fresh ?? receiptRow;

    await db
      .update(purchaseTransactions)
      .set({ receiptId: receiptRow.id })
      .where(eq(purchaseTransactions.id, responseRow.id));
    return { receiptId: receiptRow.id };
  }

  return { receiptId: null };
}
