/**
 * Original receipt generation instant.
 * `ioms_receipts.created_at` is the real clock time unless the receipt was dated
 * from a payment / transaction date, in which case it stores `YYYY-MM-DDT12:00:00.000Z`.
 * The generation clock then lives on the linked source row or the receipt audit entry.
 */
import { inArray } from "drizzle-orm";
import {
  advanceRentDeposits,
  auditLog,
  marketFeeLedger,
  marketTransactions,
  rentInvoicePaymentAllocations,
} from "@shared/db-schema";
import { isRealReceiptInstant } from "@shared/receipt-generated-on";
import { db } from "./db";

export type ReceiptGeneratedAtInput = {
  id: string;
  createdAt: string;
  sourceModule?: string | null;
  sourceRecordId?: string | null;
};

function realInstant(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return isRealReceiptInstant(raw) ? raw : null;
}

function earlier(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function auditCreatedAt(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  return realInstant((value as { createdAt?: unknown }).createdAt);
}

export async function resolveReceiptGeneratedAtMap(
  rows: ReceiptGeneratedAtInput[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const pending: ReceiptGeneratedAtInput[] = [];
  for (const row of rows) {
    const created = String(row.createdAt ?? "").trim();
    if (isRealReceiptInstant(created)) out.set(row.id, created);
    else pending.push(row);
  }
  if (pending.length === 0) return out;

  const pendingIds = pending.map((r) => r.id);
  const sourceIds = Array.from(
    new Set(pending.map((r) => String(r.sourceRecordId ?? "").trim()).filter(Boolean)),
  );
  const refundTxIds = pending
    .map((r) => String(r.sourceRecordId ?? "").trim())
    .filter((id) => id.startsWith("case_e_sd_refund:"))
    .map((id) => id.slice("case_e_sd_refund:".length))
    .filter(Boolean);
  const txLookupIds = Array.from(new Set([...sourceIds, ...refundTxIds]));

  const sourceAt = new Map<string, string>();

  const txRows =
    txLookupIds.length > 0 || pendingIds.length > 0
      ? await db
          .select({
            id: marketTransactions.id,
            receiptId: marketTransactions.receiptId,
            sdRefundReceiptId: marketTransactions.sdRefundReceiptId,
            createdAt: marketTransactions.createdAt,
            finalizedAt: marketTransactions.finalizedAt,
            sdRefundRecordedAt: marketTransactions.sdRefundRecordedAt,
          })
          .from(marketTransactions)
          .where(
            txLookupIds.length > 0
              ? inArray(marketTransactions.id, txLookupIds)
              : inArray(marketTransactions.receiptId, pendingIds),
          )
      : [];

  const txById = new Map(txRows.map((t) => [t.id, t]));
  const txByReceipt = new Map<string, (typeof txRows)[number]>();
  const txByRefundReceipt = new Map<string, (typeof txRows)[number]>();
  for (const tx of txRows) {
    if (tx.receiptId) txByReceipt.set(tx.receiptId, tx);
    if (tx.sdRefundReceiptId) txByRefundReceipt.set(tx.sdRefundReceiptId, tx);
  }

  // Also catch market-fee receipts linked only by receipt_id when the source id lookup missed them.
  if (pendingIds.length > 0) {
    const byReceipt = await db
      .select({
        id: marketTransactions.id,
        receiptId: marketTransactions.receiptId,
        sdRefundReceiptId: marketTransactions.sdRefundReceiptId,
        createdAt: marketTransactions.createdAt,
        finalizedAt: marketTransactions.finalizedAt,
        sdRefundRecordedAt: marketTransactions.sdRefundRecordedAt,
      })
      .from(marketTransactions)
      .where(inArray(marketTransactions.receiptId, pendingIds));
    for (const tx of byReceipt) {
      txById.set(tx.id, tx);
      if (tx.receiptId) txByReceipt.set(tx.receiptId, tx);
    }
    const byRefund = await db
      .select({
        id: marketTransactions.id,
        receiptId: marketTransactions.receiptId,
        sdRefundReceiptId: marketTransactions.sdRefundReceiptId,
        createdAt: marketTransactions.createdAt,
        finalizedAt: marketTransactions.finalizedAt,
        sdRefundRecordedAt: marketTransactions.sdRefundRecordedAt,
      })
      .from(marketTransactions)
      .where(inArray(marketTransactions.sdRefundReceiptId, pendingIds));
    for (const tx of byRefund) {
      txById.set(tx.id, tx);
      if (tx.sdRefundReceiptId) txByRefundReceipt.set(tx.sdRefundReceiptId, tx);
    }
  }

  for (const row of pending) {
    const sourceId = String(row.sourceRecordId ?? "").trim();
    const refundTxId = sourceId.startsWith("case_e_sd_refund:")
      ? sourceId.slice("case_e_sd_refund:".length)
      : "";
    const refundTx = (refundTxId && txById.get(refundTxId)) || txByRefundReceipt.get(row.id);
    const refundAt = realInstant(refundTx?.sdRefundRecordedAt);
    if (refundAt) {
      sourceAt.set(row.id, refundAt);
      continue;
    }
    const tx = (sourceId && txById.get(sourceId)) || txByReceipt.get(row.id);
    const txAt = realInstant(tx?.finalizedAt) ?? realInstant(tx?.createdAt);
    if (txAt) sourceAt.set(row.id, txAt);
  }

  const unresolvedAfterTx = pending.filter((r) => !sourceAt.has(r.id)).map((r) => r.id);
  if (unresolvedAfterTx.length > 0) {
    const ledgerRows = await db
      .select({ receiptId: marketFeeLedger.receiptId, createdAt: marketFeeLedger.createdAt })
      .from(marketFeeLedger)
      .where(inArray(marketFeeLedger.receiptId, unresolvedAfterTx));
    for (const row of ledgerRows) {
      const at = realInstant(row.createdAt);
      if (row.receiptId && at) sourceAt.set(row.receiptId, earlier(sourceAt.get(row.receiptId) ?? null, at) ?? at);
    }

    const depositRows = await db
      .select({
        id: advanceRentDeposits.id,
        receiptId: advanceRentDeposits.receiptId,
        createdAt: advanceRentDeposits.createdAt,
      })
      .from(advanceRentDeposits)
      .where(inArray(advanceRentDeposits.receiptId, unresolvedAfterTx));
    for (const row of depositRows) {
      const at = realInstant(row.createdAt);
      if (row.receiptId && at) sourceAt.set(row.receiptId, at);
    }

    const advSourceIds = pending
      .filter((r) => !sourceAt.has(r.id))
      .map((r) => String(r.sourceRecordId ?? "").trim())
      .filter(Boolean);
    if (advSourceIds.length > 0) {
      const bySource = await db
        .select({
          id: advanceRentDeposits.id,
          receiptId: advanceRentDeposits.receiptId,
          createdAt: advanceRentDeposits.createdAt,
        })
        .from(advanceRentDeposits)
        .where(inArray(advanceRentDeposits.id, advSourceIds));
      const byId = new Map(bySource.map((d) => [d.id, d]));
      for (const row of pending) {
        if (sourceAt.has(row.id)) continue;
        const dep = byId.get(String(row.sourceRecordId ?? "").trim());
        const at = realInstant(dep?.createdAt);
        if (at) sourceAt.set(row.id, at);
      }
    }

    const still = pending.filter((r) => !sourceAt.has(r.id)).map((r) => r.id);
    if (still.length > 0) {
      const allocRows = await db
        .select({
          receiptId: rentInvoicePaymentAllocations.receiptId,
          createdAt: rentInvoicePaymentAllocations.createdAt,
        })
        .from(rentInvoicePaymentAllocations)
        .where(inArray(rentInvoicePaymentAllocations.receiptId, still));
      for (const row of allocRows) {
        const at = realInstant(row.createdAt);
        if (row.receiptId && at) {
          sourceAt.set(row.receiptId, earlier(sourceAt.get(row.receiptId) ?? null, at) ?? at);
        }
      }
    }
  }

  const needAudit = pending.filter((r) => !sourceAt.has(r.id)).map((r) => r.id);
  const auditAt = new Map<string, string>();
  if (needAudit.length > 0) {
    const audits = await db
      .select({
        recordId: auditLog.recordId,
        createdAt: auditLog.createdAt,
        beforeValue: auditLog.beforeValue,
      })
      .from(auditLog)
      .where(inArray(auditLog.recordId, needAudit));
    const originalCreated = new Map<string, string>();
    for (const row of audits) {
      const recordId = String(row.recordId ?? "").trim();
      if (!recordId) continue;
      const before = auditCreatedAt(row.beforeValue);
      if (before) originalCreated.set(recordId, earlier(originalCreated.get(recordId) ?? null, before) ?? before);
      const logged = realInstant(row.createdAt);
      if (logged) auditAt.set(recordId, earlier(auditAt.get(recordId) ?? null, logged) ?? logged);
    }
    for (const [recordId, at] of originalCreated) auditAt.set(recordId, at);
  }

  for (const row of pending) {
    const resolved = sourceAt.get(row.id) ?? auditAt.get(row.id) ?? String(row.createdAt ?? "").trim();
    out.set(row.id, resolved);
  }
  return out;
}

export async function resolveReceiptGeneratedAt(row: ReceiptGeneratedAtInput): Promise<string> {
  const map = await resolveReceiptGeneratedAtMap([row]);
  return map.get(row.id) ?? String(row.createdAt ?? "").trim();
}

export async function withReceiptGeneratedAt<T extends ReceiptGeneratedAtInput>(
  rows: T[],
): Promise<Array<T & { generatedAt: string }>> {
  const map = await resolveReceiptGeneratedAtMap(rows);
  return rows.map((row) => ({
    ...row,
    generatedAt: map.get(row.id) ?? String(row.createdAt ?? "").trim(),
  }));
}
