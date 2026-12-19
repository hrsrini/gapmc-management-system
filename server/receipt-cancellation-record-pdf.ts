import type { InferSelectModel } from "drizzle-orm";
import { iomsReceipts, receiptCancellationRequests, users } from "@shared/db-schema";
import { inArray } from "drizzle-orm";
import { db } from "./db";
import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import { pdfSafeText } from "./pdf-safe-text";

type RequestRow = InferSelectModel<typeof receiptCancellationRequests>;
type ReceiptRow = InferSelectModel<typeof iomsReceipts>;

export async function buildCancellationRecordPdf(
  request: RequestRow,
  receipt: ReceiptRow,
  approver: { name: string; designation: string },
): Promise<Buffer> {
  const ids = [request.initiatedBy, request.verifiedBy, request.decidedBy].filter((v): v is string => Boolean(v));
  const people =
    ids.length === 0 ? [] : await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const PDFDocument = await loadPdfDocumentConstructor();
  const doc = new PDFDocument({ size: "A4", margin: 48 });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));

  await new Promise<void>((resolve, reject) => {
    doc.on("end", () => resolve());
    doc.on("error", reject);
    doc.fontSize(14).text(pdfSafeText("GAPLMB — Receipt Cancellation Record"), { align: "center" });
    doc.moveDown(0.4);
    doc.fontSize(10).text(pdfSafeText("Cancelled – Null and Void"), { align: "center" });
    doc.moveDown();
    const lines = [
      ["Original receipt number", receipt.receiptNo],
      ["Receipt date", String(receipt.createdAt).slice(0, 10)],
      ["Payer", receipt.payerName ?? "—"],
      ["Head", receipt.revenueHead],
      ["Amount", `Rs. ${Number(receipt.totalAmount ?? 0).toFixed(2)}`],
      ["Reason for cancellation", request.reason ?? "—"],
      ["Cancellation reference", request.cancellationRef ?? "—"],
      ["Accounting reversal reference", request.reversalRef ?? "—"],
      ["Request number", request.requestNo ?? "—"],
      [
        "Initiated by",
        `${request.initiatedBy ? nameById.get(request.initiatedBy) ?? request.initiatedBy : "—"} · ${request.initiatedAt ?? "—"}`,
      ],
      [
        "Verified by",
        `${request.verifiedBy ? nameById.get(request.verifiedBy) ?? request.verifiedBy : "—"} · ${request.verifiedAt ?? "—"}`,
      ],
      [
        "Approved by",
        `${approver.name}, ${approver.designation} · ${request.decidedAt ?? request.cancelledAt ?? "—"}`,
      ],
    ];
    for (const [label, value] of lines) {
      doc.fontSize(10).text(pdfSafeText(`${label}: ${value}`));
      doc.moveDown(0.35);
    }
    doc.moveDown();
    doc.fontSize(9).text(
      pdfSafeText(
        "This record is the acknowledgement of cancellation. The original receipt is retained for audit. Cancellation does not result in a refund.",
      ),
    );
    doc.end();
  });
  return Buffer.concat(chunks);
}

export function stampCancelledReceiptPage(
  doc: PDFKit.PDFDocument,
  receipt: {
    cancellationRef?: string | null;
    cancelledAt?: string | null;
    cancelledApprovedByName?: string | null;
  },
): void {
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  doc.save();
  doc.rotate(-28, { origin: [pageW / 2, pageH / 2] });
  doc.fontSize(28).fillColor("#b91c1c").opacity(0.28).text(pdfSafeText("CANCELLED – NULL AND VOID"), 36, pageH / 2 - 36, {
    width: pageW - 72,
    align: "center",
  });
  doc.fontSize(8).fillColor("#7f1d1d").opacity(0.7).text(
    pdfSafeText(
      "This receipt has been cancelled through the authorised online approval process. Original receipt retained for audit and record purposes.",
    ),
    48,
    pageH / 2 + 8,
    { width: pageW - 96, align: "center" },
  );
  doc.restore();
  const previousBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.opacity(1).fillColor("#7f1d1d").fontSize(7);
  const ref = String(receipt.cancellationRef ?? "").trim() || "—";
  const on = String(receipt.cancelledAt ?? "").trim().slice(0, 10) || "—";
  const by = String(receipt.cancelledApprovedByName ?? "").trim() || "Accounts Officer";
  const footer = pdfSafeText(`Cancelled ${ref} on ${on} by ${by}`);
  // Keep both A5 copy footers inside the printable area so PDFKit does not add a blank page.
  doc.text(footer, 36, 386, { width: pageW - 72, align: "center", lineBreak: false });
  doc.text(footer, 36, 758, { width: pageW - 72, align: "center", lineBreak: false });
  doc.page.margins.bottom = previousBottom;
  doc.fillColor("#000000");
}
