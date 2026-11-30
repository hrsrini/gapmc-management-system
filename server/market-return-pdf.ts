/**
 * Market Fee Monthly Return — A4 landscape PDF matching the Board printed form.
 */
import type { InferSelectModel } from "drizzle-orm";
import { marketMonthlyReturns, marketMonthlyReturnLines } from "@shared/db-schema";
import { formatInrPdf } from "@shared/format-inr";
import { formatInrAmountWordsLine } from "./inr-amount-words";
import { formatReceiptDateDmYyyy } from "./receipt-pdf-shared";
import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import { pdfSafeText } from "./pdf-safe-text";

type PdfDoc = InstanceType<Awaited<ReturnType<typeof loadPdfDocumentConstructor>>>;

type ReturnRow = InferSelectModel<typeof marketMonthlyReturns>;
type LineRow = InferSelectModel<typeof marketMonthlyReturnLines>;

export type MarketReturnCommodityMeta = {
  name: string;
  unit?: string | null;
};

/** Optional producer/trader purchase split for a commodity (falls back to total under producers). */
export type MarketReturnPurchaseSplit = {
  producerQty: number;
  producerValueInr: number;
  traderQty: number;
  traderValueInr: number;
};

export type MarketReturnPdfTrader = {
  firmName: string;
  licenceNoWithClass: string;
  address: string;
};

const ROWS_PER_PAGE = 12;
const BOARD_NAME = "The Goa Agricultural Produce & Livestock Marketing Board";
const BOARD_PLACE = "Arlem - Margao - Goa";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatWholeQtyPdf(n: unknown): string {
  const v = Number(n);
  if (!Number.isFinite(v) || Math.abs(v) < 0.0005) return "-";
  return Math.round(v).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function formatValuePdf(n: unknown): string {
  const v = Number(n);
  if (!Number.isFinite(v) || Math.abs(v) < 0.0005) return "-";
  return formatInrPdf(v, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function periodLabel(periodYm: string): string {
  const m = String(periodYm ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(m)) return m || "—";
  const y = Number(m.slice(0, 4));
  const mo = Number(m.slice(5, 7));
  const name = MONTH_NAMES[mo - 1] ?? m.slice(5, 7);
  return `${name} ${y}`;
}

function formatGeneratedAtIst(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}-${get("month")}-${get("year")} ${get("hour")}:${get("minute")}:${get("second")} IST`;
}

type Col = { key: string; label: string; width: number; align: "left" | "right" | "center" };

function buildColumns(contentWidth: number): Col[] {
  // Match Board form: commodity + open + 2×(qty,value) + sale + close
  const commodityW = Math.round(contentWidth * 0.18);
  const rest = contentWidth - commodityW;
  const openW = Math.round(rest * 0.12);
  const qtyW = Math.round(rest * 0.11);
  const valW = Math.round(rest * 0.14);
  const saleW = Math.round(rest * 0.13);
  const closeW = rest - openW - qtyW * 2 - valW * 2 - saleW;
  return [
    { key: "commodity", label: "Name of Commodity", width: commodityW, align: "left" },
    { key: "open", label: "Opening Balance\n(Only Quantity)", width: openW, align: "right" },
    { key: "prodQty", label: "Quantity", width: qtyW, align: "right" },
    { key: "prodVal", label: "Value", width: valW, align: "right" },
    { key: "trQty", label: "Quantity", width: qtyW, align: "right" },
    { key: "trVal", label: "Value", width: valW, align: "right" },
    { key: "sale", label: "Total Sale during\nthe month", width: saleW, align: "right" },
    { key: "close", label: "Closing Stock", width: closeW, align: "right" },
  ];
}

function drawCellBorder(
  doc: PdfDoc,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  doc.rect(x, y, w, h).stroke();
}

function drawWrappedCentered(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { bold?: boolean; size?: number },
): void {
  if (opts?.bold) doc.font("Helvetica-Bold");
  else doc.font("Helvetica");
  doc.fontSize(opts?.size ?? 7);
  const safe = pdfSafeText(text);
  const textH = doc.heightOfString(safe, { width: w - 4, align: "center" });
  const ty = y + Math.max(2, (h - textH) / 2);
  doc.text(safe, x + 2, ty, { width: w - 4, align: "center", lineGap: 0 });
  doc.font("Helvetica");
}

function drawWrappedAlign(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  align: "left" | "right" | "center",
  opts?: { bold?: boolean; size?: number },
): void {
  if (opts?.bold) doc.font("Helvetica-Bold");
  else doc.font("Helvetica");
  doc.fontSize(opts?.size ?? 8);
  const safe = pdfSafeText(text);
  const textH = doc.heightOfString(safe, { width: w - 4, align });
  const ty = y + Math.max(2, (h - textH) / 2);
  doc.text(safe, x + 2, ty, { width: w - 4, align, lineGap: 0 });
  doc.font("Helvetica");
}

type PdfLine = {
  commodityLabel: string;
  openingQty: number;
  producerQty: number;
  producerValueInr: number;
  traderQty: number;
  traderValueInr: number;
  salesQty: number;
  closingQty: number;
};

function resolveLines(
  lines: LineRow[],
  commodityById: Record<string, MarketReturnCommodityMeta>,
  purchaseSplitByCommodityId?: Record<string, MarketReturnPurchaseSplit>,
): PdfLine[] {
  return lines.map((l) => {
    const id = String(l.commodityId ?? "");
    const meta = commodityById[id];
    const name = meta?.name?.trim() || id || "—";
    const unit = meta?.unit?.trim();
    const commodityLabel = unit ? `${name} (${unit})` : name;
    const split = purchaseSplitByCommodityId?.[id];
    const totalQty = Number(l.purchaseQty ?? 0) || 0;
    const totalVal = Number(l.purchaseValueInr ?? 0) || 0;
    return {
      commodityLabel,
      openingQty: Number(l.openingQty ?? 0) || 0,
      producerQty: split ? split.producerQty : totalQty,
      producerValueInr: split ? split.producerValueInr : totalVal,
      traderQty: split ? split.traderQty : 0,
      traderValueInr: split ? split.traderValueInr : 0,
      salesQty: Number(l.salesQty ?? 0) || 0,
      closingQty: Number(l.closingQty ?? 0) || 0,
    };
  });
}

function chunkPages(all: PdfLine[]): PdfLine[][] {
  if (all.length === 0) return [[]];
  const pages: PdfLine[][] = [];
  for (let i = 0; i < all.length; i += ROWS_PER_PAGE) {
    pages.push(all.slice(i, i + ROWS_PER_PAGE));
  }
  return pages;
}

export async function buildMarketReturnPdf(params: {
  ret: ReturnRow;
  lines: LineRow[];
  yardLabel: string;
  trader: MarketReturnPdfTrader;
  commodityById?: Record<string, MarketReturnCommodityMeta>;
  purchaseSplitByCommodityId?: Record<string, MarketReturnPurchaseSplit>;
  directorName?: string | null;
  /** @deprecated use trader */
  traderLabel?: string;
}): Promise<Buffer> {
  const {
    ret,
    lines,
    trader,
    commodityById = {},
    purchaseSplitByCommodityId,
    directorName,
  } = params;
  const PDFDocument = await loadPdfDocumentConstructor();
  const generatedAt = formatGeneratedAtIst();
  const returnNo = String(ret.acknowledgementRef ?? "").trim() || "—";
  const monthTitle = periodLabel(ret.period);
  const submitDate = formatReceiptDateDmYyyy(ret.submittedAt ?? ret.updatedAt ?? ret.createdAt);
  const deadline = ret.deadlineDate ? formatReceiptDateDmYyyy(ret.deadlineDate) : "";
  const daysLate = Number(ret.daysLate ?? 0) || 0;
  const isLate = Boolean(ret.lateSubmissionFlag) || daysLate > 0;
  const fee = Number(ret.totalMarketFeeInr ?? 0) || 0;
  const interest = Number(ret.interestAmountInr ?? 0) || 0;
  const director = String(directorName ?? "").trim() || "Ulhas Umarye";

  const pdfLines = resolveLines(lines, commodityById, purchaseSplitByCommodityId);
  const pages = chunkPages(pdfLines);
  const pageCount = pages.length;

  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margins: { top: 28, bottom: 28, left: 32, right: 32 },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));

  await new Promise<void>((resolve, reject) => {
    doc.on("end", () => resolve());
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentWidth = right - left;
    const cols = buildColumns(contentWidth);
    const headerRowH = 34;
    const dataRowH = 18;
    const bottomReserve = 118;

    const drawPageChrome = (pageIndex: number, isLast: boolean) => {
      let y = doc.page.margins.top;

      doc.font("Helvetica").fontSize(9).fillColor("#000");
      doc.text("To", left, y, { width: contentWidth * 0.55, align: "left" });
      doc.font("Helvetica-Bold").fontSize(10);
      doc.text(`Monthly Return for`, left + contentWidth * 0.55, y, {
        width: contentWidth * 0.45,
        align: "right",
      });
      y += 12;
      doc.font("Helvetica-Bold").fontSize(11);
      doc.text(BOARD_NAME, left, y, { width: contentWidth * 0.62, align: "left" });
      doc.font("Helvetica-Bold").fontSize(11);
      doc.text(monthTitle, left + contentWidth * 0.55, y, {
        width: contentWidth * 0.45,
        align: "right",
      });
      y += 14;
      doc.font("Helvetica").fontSize(9);
      doc.text(BOARD_PLACE, left, y, { width: contentWidth * 0.55 });
      y += 16;

      doc.font("Helvetica").fontSize(9);
      doc.text("Name of the Trader / C. Agent:", left, y);
      doc.font("Helvetica-Bold");
      doc.text(pdfSafeText(trader.firmName || "—"), left + 160, y, {
        width: contentWidth - 160,
      });
      y += 13;
      doc.font("Helvetica").fontSize(9);
      doc.text("Licence No.:", left, y);
      doc.font("Helvetica-Bold");
      doc.text(pdfSafeText(trader.licenceNoWithClass || "—"), left + 70, y);
      y += 13;
      doc.font("Helvetica").fontSize(9);
      doc.text("Address:", left, y);
      doc.font("Helvetica");
      doc.text(pdfSafeText(trader.address || "—"), left + 50, y, {
        width: contentWidth - 50,
      });
      y += 16;

      // Group header row for Purchases from Producers / Traders
      const tableTop = y;
      let x = left;
      // First two cols span full header height (group + sub)
      const groupH = 14;
      const subH = headerRowH - groupH;

      // Draw group band
      drawCellBorder(doc, x, tableTop, cols[0]!.width, headerRowH);
      drawWrappedCentered(doc, cols[0]!.label, x, tableTop, cols[0]!.width, headerRowH, {
        bold: true,
        size: 7,
      });
      x += cols[0]!.width;

      drawCellBorder(doc, x, tableTop, cols[1]!.width, headerRowH);
      drawWrappedCentered(doc, cols[1]!.label, x, tableTop, cols[1]!.width, headerRowH, {
        bold: true,
        size: 7,
      });
      x += cols[1]!.width;

      const prodGroupW = cols[2]!.width + cols[3]!.width;
      drawCellBorder(doc, x, tableTop, prodGroupW, groupH);
      drawWrappedCentered(
        doc,
        "Purchases from Producers during the month",
        x,
        tableTop,
        prodGroupW,
        groupH,
        { bold: true, size: 7 },
      );
      drawCellBorder(doc, x, tableTop + groupH, cols[2]!.width, subH);
      drawWrappedCentered(doc, "Quantity", x, tableTop + groupH, cols[2]!.width, subH, {
        bold: true,
        size: 7,
      });
      drawCellBorder(doc, x + cols[2]!.width, tableTop + groupH, cols[3]!.width, subH);
      drawWrappedCentered(
        doc,
        "Value",
        x + cols[2]!.width,
        tableTop + groupH,
        cols[3]!.width,
        subH,
        { bold: true, size: 7 },
      );
      x += prodGroupW;

      const trGroupW = cols[4]!.width + cols[5]!.width;
      drawCellBorder(doc, x, tableTop, trGroupW, groupH);
      drawWrappedCentered(
        doc,
        "Purchases from Traders during the month",
        x,
        tableTop,
        trGroupW,
        groupH,
        { bold: true, size: 7 },
      );
      drawCellBorder(doc, x, tableTop + groupH, cols[4]!.width, subH);
      drawWrappedCentered(doc, "Quantity", x, tableTop + groupH, cols[4]!.width, subH, {
        bold: true,
        size: 7,
      });
      drawCellBorder(doc, x + cols[4]!.width, tableTop + groupH, cols[5]!.width, subH);
      drawWrappedCentered(
        doc,
        "Value",
        x + cols[4]!.width,
        tableTop + groupH,
        cols[5]!.width,
        subH,
        { bold: true, size: 7 },
      );
      x += trGroupW;

      drawCellBorder(doc, x, tableTop, cols[6]!.width, headerRowH);
      drawWrappedCentered(doc, cols[6]!.label, x, tableTop, cols[6]!.width, headerRowH, {
        bold: true,
        size: 7,
      });
      x += cols[6]!.width;
      drawCellBorder(doc, x, tableTop, cols[7]!.width, headerRowH);
      drawWrappedCentered(doc, cols[7]!.label, x, tableTop, cols[7]!.width, headerRowH, {
        bold: true,
        size: 7,
      });

      return tableTop + headerRowH;
    };

    const drawDataRow = (rowY: number, row: PdfLine | null) => {
      const cells = row
        ? [
            row.commodityLabel,
            formatWholeQtyPdf(row.openingQty),
            formatWholeQtyPdf(row.producerQty),
            formatValuePdf(row.producerValueInr),
            formatWholeQtyPdf(row.traderQty),
            formatValuePdf(row.traderValueInr),
            formatWholeQtyPdf(row.salesQty),
            formatWholeQtyPdf(row.closingQty),
          ]
        : ["", "", "", "", "", "", "", ""];
      let x = left;
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i]!;
        drawCellBorder(doc, x, rowY, col.width, dataRowH);
        if (row) {
          drawWrappedAlign(doc, cells[i]!, x, rowY, col.width, dataRowH, col.align, {
            size: i === 0 ? 7.5 : 8,
          });
        }
        x += col.width;
      }
      return rowY + dataRowH;
    };

    const drawFooter = (pageIndex: number, isLast: boolean, afterTableY: number) => {
      let y = Math.max(afterTableY + 10, doc.page.height - doc.page.margins.bottom - bottomReserve + 4);
      const maxY = doc.page.height - doc.page.margins.bottom - 22;
      if (y > maxY - 90) y = maxY - 90;

      doc.font("Helvetica-Bold").fontSize(9).fillColor("#000");
      const feeDigits = formatInrPdf(fee, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      doc.text(
        isLast
          ? `Total Amount of Market Fee Payable to Marketing Board:- ${feeDigits}`
          : "Total Amount of Market Fee Payable to Marketing Board:- Rs.",
        left,
        y,
        { width: contentWidth * 0.7 },
      );
      y += 14;

      if (isLast) {
        doc.font("Helvetica").fontSize(8);
        doc.text(`In words: ${formatInrAmountWordsLine(fee)}`, left, y, {
          width: contentWidth * 0.72,
        });
        y += 12;
        if (isLate) {
          doc.fillColor("#7c2d12");
          doc.text(
            `Late submission: Due Date ${deadline || "—"}, Submitted on ${submitDate}${
              daysLate > 0 ? ` (${daysLate} day(s) late)` : ""
            }`,
            left,
            y,
            { width: contentWidth * 0.72 },
          );
          doc.fillColor("#000");
          y += 12;
          doc.font("Helvetica-Bold").fontSize(9);
          const interestDigits = formatInrPdf(interest, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
          doc.text(`Fine / Interest Payable :- ${interestDigits}`, left, y);
          y += 14;
        }
      }

      doc.font("Helvetica-Bold").fontSize(9);
      doc.text(`Return No. ${pdfSafeText(returnNo)}`, left, y);
      y += 12;

      doc.font("Helvetica").fontSize(8).fillColor("#333");
      doc.text("Note: The rate of fee is Rs. 1/- per Rs. 100/- worth of Produce Purchased.", left, y, {
        width: contentWidth * 0.55,
      });

      // Stamp + director + signature on last page (and lightly on earlier pages for continuity)
      const rightBlockX = left + contentWidth * 0.62;
      let ry = afterTableY + 10;
      if (isLast) {
        doc.strokeColor("#000");
        doc.rect(rightBlockX, ry, contentWidth * 0.38 - 4, 36).stroke();
        doc.font("Helvetica").fontSize(8);
        doc.text("Stamp (if applicable)", rightBlockX + 6, ry + 12, {
          width: contentWidth * 0.38 - 16,
          align: "center",
        });
        ry += 42;
        doc.font("Helvetica-Bold").fontSize(9);
        doc.text(`Director: ${pdfSafeText(director)}`, rightBlockX, ry, {
          width: contentWidth * 0.38 - 4,
        });
        ry += 16;
      } else {
        ry = y;
      }
      doc.font("Helvetica").fontSize(9);
      doc.text("Signature of Trader / C. Agent", rightBlockX, Math.max(ry, y), {
        width: contentWidth * 0.38 - 4,
      });
      doc.text(`Date : ${submitDate}`, rightBlockX, Math.max(ry, y) + 14, {
        width: contentWidth * 0.38 - 4,
      });

      const footerY = doc.page.height - doc.page.margins.bottom - 10;
      doc.font("Helvetica").fontSize(8).fillColor("#444");
      doc.text(`Returns Generated Date: ${generatedAt}`, left, footerY, {
        width: contentWidth * 0.65,
        align: "left",
      });
      doc.text(`Page ${pageIndex + 1} of ${pageCount}`, left, footerY, {
        width: contentWidth,
        align: "right",
      });
      doc.fillColor("#000");
    };

    for (let p = 0; p < pageCount; p++) {
      if (p > 0) doc.addPage();
      const isLast = p === pageCount - 1;
      let rowY = drawPageChrome(p, isLast);
      const pageRows = pages[p]!;
      // Page 1 pads to 12 blank rows (form look); later pages only data rows.
      const rowSlots = p === 0 ? ROWS_PER_PAGE : Math.max(pageRows.length, 1);
      for (let r = 0; r < rowSlots; r++) {
        rowY = drawDataRow(rowY, pageRows[r] ?? null);
      }
      drawFooter(p, isLast, rowY);
    }

    doc.end();
  });

  return Buffer.concat(chunks);
}

/** Format licence no with LM class suffix when missing (e.g. 1205 + Class A → 1205/A). */
export function formatLicenceNoWithClass(
  licenceNo: string | null | undefined,
  lmLicenseClass: string | null | undefined,
): string {
  const lic = String(licenceNo ?? "").trim();
  if (!lic) return "—";
  if (lic.includes("/")) return lic;
  const cls = String(lmLicenseClass ?? "")
    .trim()
    .toUpperCase()
    .replace(/^CLASS\s*/i, "")
    .replace(/^\//, "");
  const letter = cls.charAt(0);
  if (letter === "A" || letter === "B" || letter === "C") return `${lic}/${letter}`;
  return lic;
}
