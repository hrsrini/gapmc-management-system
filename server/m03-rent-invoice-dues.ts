/**
 * M-03 rent invoice outstanding lines for Outstanding dues (Track A / Track B / AH).
 */
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "./db";
import { iomsReceipts, rentDepositLedger, rentInvoices } from "@shared/db-schema";
import { m03InvoicePayableTotal, m03ReceiptPrincipalTowardInvoice } from "@shared/m03-receipt-breakdown";
import { rentInvoicePayableWithRounding } from "@shared/rent-invoice-gst";
import { unifiedEntityIdFromTrackB } from "@shared/unified-entity-id";
import { roundInterestToNearestRupee } from "./rent-interest";
import { upsertActiveInvoiceRounding } from "./invoice-rounding-persist";

export type M03RentInvoiceDueRow = {
  kind: "RentInvoice";
  invoiceId: string;
  invoiceNo: string | null;
  periodMonth: string;
  assetId: string;
  yardId: string;
  totalAmount: number;
  /** Taxable rent on the invoice (ex-GST). */
  rentAmount: number;
  cgst: number;
  sgst: number;
  paidAmount: number;
  /** Outstanding rent invoice principal (rent + GST), excluding arrears interest. */
  outstandingAmount: number;
  outstandingRentAmount: number;
  /** Unpaid interest (net accrual) rounded once to nearest whole rupee for collection. */
  outstandingInterestAmount: number;
  unpaidInterestLedgerEntryIds: string[];
  status: string;
};

const OPEN_INVOICE_STATUSES = ["Approved", "Overdue", "Paid", "Reversed"] as const;

function paidPrincipalByInvoice(
  recs: Array<{
    sourceRecordId: string | null;
    status: string | null;
    sourceModule: string | null;
    revenueHead: string;
    totalAmount: number | null;
    m03BreakdownJson?: string | null;
  }>,
): Record<string, number> {
  const paidByInvoice: Record<string, number> = {};
  for (const r of recs) {
    const invId = String(r.sourceRecordId ?? "");
    if (!invId) continue;
    const isPaid = String(r.status ?? "") === "Paid" || String(r.status ?? "") === "Reconciled";
    if (!isPaid) continue;
    paidByInvoice[invId] =
      (paidByInvoice[invId] ?? 0) + m03ReceiptPrincipalTowardInvoice(r);
  }
  return paidByInvoice;
}

async function unpaidInterestByInvoice(
  invoiceIds: string[],
): Promise<Record<string, { amount: number; entryIds: string[] }>> {
  if (invoiceIds.length === 0) return {};
  const rows = await db
    .select()
    .from(rentDepositLedger)
    .where(and(inArray(rentDepositLedger.invoiceId, invoiceIds), eq(rentDepositLedger.entryType, "Interest")));
  const result: Record<string, { amount: number; entryIds: string[]; creditIds: string[] }> = {};
  for (const row of rows) {
    if (String(row.interestPaymentStatus ?? "").trim() === "Paid") continue;
    const invId = String(row.invoiceId ?? "").trim();
    if (!invId) continue;
    const debit = Number(row.debit ?? 0);
    const credit = Number(row.credit ?? 0);
    const bucket = result[invId] ?? { amount: 0, entryIds: [], creditIds: [] };
    // Net unpaid accrual = debits − correcting credits (grace / slab reductions).
    bucket.amount += debit - credit;
    if (debit > 0.005) bucket.entryIds.push(row.id);
    if (credit > 0.005) bucket.creditIds.push(row.id);
    result[invId] = bucket;
  }
  const out: Record<string, { amount: number; entryIds: string[] }> = {};
  for (const invId of Object.keys(result)) {
    const net = Math.round(result[invId].amount * 100) / 100;
    const amount = roundInterestToNearestRupee(Math.max(0, net));
    // Settlement marks debit + credit accrual rows together.
    out[invId] = {
      amount,
      entryIds: [...result[invId].entryIds, ...result[invId].creditIds],
    };
  }
  return out;
}

/** Ensure Outstanding Dues interest matches today's GAPLMB slabs (incl. 1st–10th grace). */
async function syncInterestAccrualForInvoices(invoiceIds: string[]): Promise<void> {
  if (invoiceIds.length === 0) return;
  try {
    const { syncM03RentInterestAccrual } = await import("./cron-m03-rent-arrears-interest");
    await syncM03RentInterestAccrual({ invoiceIds });
  } catch (e) {
    console.warn("[m03-dues] interest sync failed:", e);
  }
}

/**
 * Self-heal open invoice status from counter receipts:
 * - Fully collected → Paid
 * - Still marked Paid but unpaid (typically after cheque/DD Reversed) → Reversed when a
 *   dishonoured Cheque/DD receipt exists for the invoice; otherwise reopen Approved/Overdue
 */
async function syncOpenInvoiceStatusesFromReceipts(
  invs: Array<{
    id: string;
    periodMonth: string;
    totalAmount: number | null;
    status: string | null;
  }>,
  recs: Array<{
    sourceRecordId: string | null;
    status: string | null;
    paymentMode?: string | null;
    m03BreakdownJson?: string | null;
  }>,
  paidByInvoice: Record<string, number>,
): Promise<void> {
  const { maybeMarkM03InvoicePaidFromSettledReceipts, m03InvoiceIdsCoveredByReceipt } = await import(
    "./receipt-deposit-service"
  );
  for (const inv of invs) {
    const paid = Number(paidByInvoice[inv.id] ?? 0);
    const total = Number(inv.totalAmount ?? 0);
    const st = String(inv.status ?? "");
    try {
      if (st !== "Paid") {
        await maybeMarkM03InvoicePaidFromSettledReceipts(inv.id);
        if (paid >= total - 0.01 && total > 0) inv.status = "Paid";
        continue;
      }
      if (paid >= total - 0.01) continue;
      const hasDishonouredCheque = recs.some((r) => {
        if (String(r.status ?? "") !== "Reversed") return false;
        const mode = String(r.paymentMode ?? "");
        if (mode !== "Cheque" && mode !== "DD") return false;
        return m03InvoiceIdsCoveredByReceipt({
          sourceModule: "M-03",
          sourceRecordId: r.sourceRecordId,
          m03BreakdownJson: r.m03BreakdownJson,
        }).includes(inv.id);
      });
      const nextStatus = hasDishonouredCheque
        ? "Reversed"
        : (() => {
            const today = new Date().toISOString().slice(0, 10);
            const periodEnd = String(inv.periodMonth ?? "").trim();
            const overdue =
              /^\d{4}-\d{2}$/.test(periodEnd) &&
              `${periodEnd}-01`.slice(0, 7) < today.slice(0, 7);
            return overdue ? "Overdue" : "Approved";
          })();
      await db.update(rentInvoices).set({ status: nextStatus }).where(eq(rentInvoices.id, inv.id));
      inv.status = nextStatus;
    } catch (e) {
      console.warn("[m03-dues] invoice status sync failed:", inv.id, e);
    }
  }
}

/** Align stored total_amount + rounding audit with printed invoice (nearest ₹). */
async function healInvoicePayableTotals(
  invs: Array<{
    id: string;
    invoiceNo: string | null;
    totalAmount: number | null;
    rentAmount?: number | null;
    cgst?: number | null;
    sgst?: number | null;
  }>,
): Promise<void> {
  for (const inv of invs) {
    const rounding = rentInvoicePayableWithRounding(
      Number(inv.rentAmount ?? 0),
      0,
      Number(inv.cgst ?? 0),
      Number(inv.sgst ?? 0),
    );
    if (!(rounding.finalAmount > 0)) continue;
    const stored = Number(inv.totalAmount ?? 0);
    if (Math.abs(stored - rounding.finalAmount) < 0.005) continue;
    try {
      await db
        .update(rentInvoices)
        .set({ totalAmount: rounding.finalAmount })
        .where(eq(rentInvoices.id, inv.id));
      inv.totalAmount = rounding.finalAmount;
      await upsertActiveInvoiceRounding({
        invoiceId: inv.id,
        invoiceModule: "M-03-Rent",
        invoiceNo: inv.invoiceNo,
        rounding,
        createdBy: "system:dues-payable-heal",
      });
    } catch (e) {
      console.warn("[m03-dues] payable heal failed:", inv.id, e);
    }
  }
}

async function invoiceRowsToDues(
  invs: Array<{
    id: string;
    invoiceNo: string | null;
    periodMonth: string;
    assetId: string;
    yardId: string;
    totalAmount: number | null;
    rentAmount?: number | null;
    cgst?: number | null;
    sgst?: number | null;
    status: string | null;
  }>,
  paidByInvoice: Record<string, number>,
): Promise<M03RentInvoiceDueRow[]> {
  const invoiceIds = invs.map((i) => i.id);
  const interestByInvoice = await unpaidInterestByInvoice(invoiceIds);
  const dues: M03RentInvoiceDueRow[] = [];
  for (const i of invs) {
    const total = m03InvoicePayableTotal(i);
    const paid = Number(paidByInvoice[i.id] ?? 0);
    const outstandingRent = Math.max(0, Math.round((total - paid) * 100) / 100);
    const interest = interestByInvoice[i.id];
    const outstandingInterest = interest?.amount ?? 0;
    const unpaidInterestLedgerEntryIds = interest?.entryIds ?? [];
    if (outstandingRent <= 0.005 && outstandingInterest <= 0.005) continue;
    dues.push({
      kind: "RentInvoice",
      invoiceId: i.id,
      invoiceNo: i.invoiceNo,
      periodMonth: i.periodMonth,
      assetId: i.assetId,
      yardId: i.yardId,
      totalAmount: total,
      rentAmount: Number(i.rentAmount ?? 0),
      cgst: Number(i.cgst ?? 0),
      sgst: Number(i.sgst ?? 0),
      paidAmount: paid,
      outstandingAmount: outstandingRent,
      outstandingRentAmount: outstandingRent,
      outstandingInterestAmount: outstandingInterest,
      unpaidInterestLedgerEntryIds,
      status: String(i.status ?? ""),
    });
  }
  return dues;
}

/** Track A: trader licence id on `rent_invoices.tenant_licence_id`. */
export async function listM03RentInvoiceDuesForTraderLicence(
  tenantLicenceId: string,
): Promise<M03RentInvoiceDueRow[]> {
  const invs = await db
    .select()
    .from(rentInvoices)
    .where(
      and(
        eq(rentInvoices.tenantLicenceId, tenantLicenceId),
        inArray(rentInvoices.status, [...OPEN_INVOICE_STATUSES]),
      ),
    );

  const invoiceIds = invs.map((i) => i.id);
  const recs =
    invoiceIds.length === 0
      ? []
      : await db
          .select()
          .from(iomsReceipts)
          .where(and(eq(iomsReceipts.sourceModule, "M-03"), inArray(iomsReceipts.sourceRecordId, invoiceIds)));

  const paidBy = paidPrincipalByInvoice(recs);
  await syncOpenInvoiceStatusesFromReceipts(invs, recs, paidBy);
  await healInvoicePayableTotals(invs);
  await syncInterestAccrualForInvoices(invoiceIds);
  return await invoiceRowsToDues(invs, paidBy);
}

/** Track B (non-Govt): entity id on `entity_id` and/or unified `TB:<entity_id>` tenant key. */
export async function listM03RentInvoiceDuesForTrackBEntity(
  entityId: string,
): Promise<M03RentInvoiceDueRow[]> {
  const eid = String(entityId ?? "").trim();
  if (!eid) return [];
  const tbUnified = unifiedEntityIdFromTrackB(eid);
  const invs = await db
    .select()
    .from(rentInvoices)
    .where(
      and(
        or(eq(rentInvoices.entityId, eid), eq(rentInvoices.tenantLicenceId, tbUnified)),
        inArray(rentInvoices.status, [...OPEN_INVOICE_STATUSES]),
      ),
    );

  const invoiceIds = invs.map((i) => i.id);
  const recs =
    invoiceIds.length === 0
      ? []
      : await db
          .select()
          .from(iomsReceipts)
          .where(and(eq(iomsReceipts.sourceModule, "M-03"), inArray(iomsReceipts.sourceRecordId, invoiceIds)));

  const paidBy = paidPrincipalByInvoice(recs);
  await syncOpenInvoiceStatusesFromReceipts(invs, recs, paidBy);
  await healInvoicePayableTotals(invs);
  await syncInterestAccrualForInvoices(invoiceIds);
  return await invoiceRowsToDues(invs, paidBy);
}

/** Explain why Track B Commercial/Ad-hoc dues are empty when invoices exist but are fully collected. */
export async function describeTrackBCoveredInvoices(entityId: string): Promise<string | null> {
  const eid = String(entityId ?? "").trim();
  if (!eid) return null;
  const tbUnified = unifiedEntityIdFromTrackB(eid);
  const invs = await db
    .select({
      id: rentInvoices.id,
      invoiceNo: rentInvoices.invoiceNo,
      status: rentInvoices.status,
      totalAmount: rentInvoices.totalAmount,
    })
    .from(rentInvoices)
    .where(
      and(
        or(eq(rentInvoices.entityId, eid), eq(rentInvoices.tenantLicenceId, tbUnified)),
        inArray(rentInvoices.status, [...OPEN_INVOICE_STATUSES]),
      ),
    );
  if (invs.length === 0) return null;

  const invoiceIds = invs.map((i) => i.id);
  const recs = await db
    .select()
    .from(iomsReceipts)
    .where(and(eq(iomsReceipts.sourceModule, "M-03"), inArray(iomsReceipts.sourceRecordId, invoiceIds)));
  const paidByInvoice = paidPrincipalByInvoice(recs);

  const covered: string[] = [];
  for (const inv of invs) {
    const total = Number(inv.totalAmount ?? 0);
    const paid = Number(paidByInvoice[inv.id] ?? 0);
    if (total > 0.005 && paid >= total - 0.01) {
      const no = String(inv.invoiceNo ?? inv.id).trim();
      const paidRec = recs.find(
        (r) =>
          String(r.sourceRecordId) === inv.id &&
          (String(r.status) === "Paid" || String(r.status) === "Reconciled"),
      );
      const receiptBit = paidRec?.receiptNo ? ` (receipt ${paidRec.receiptNo})` : "";
      covered.push(`${no}${receiptBit}`);
    }
  }
  if (covered.length === 0) return null;
  return (
    `M-03 invoice(s) ${covered.join(", ")} are fully covered by Paid counter receipt(s), so outstanding is ₹0. ` +
    `Nothing further is due at the counter. If payment was recorded in error, reverse the receipt first.`
  );
}
