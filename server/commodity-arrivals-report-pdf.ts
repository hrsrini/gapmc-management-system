import fs from "fs";
import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import {
  formatChangePct,
  formatDmy,
  formatIndianNumber,
  type CommodityReportResult,
  type CommodityReportRow,
} from "@shared/commodity-arrivals-report";

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN = 36;
const FONT_SIZE = 12;
const BOARD = "Goa Agricultural Produce and Livestock Marketing Board";
const TITLE = "Commodity Arrivals and Price Trend Report";

type View = "summary" | "period";

type Col = { key: string; header: string; widthPct: number; kind: "text" | "num" };

const SUMMARY_COLS: Col[] = [
  { key: "locationLabel", header: "Location", widthPct: 12, kind: "text" },
  { key: "commodityName", header: "Commodity", widthPct: 12, kind: "text" },
  { key: "qty", header: "Qty (Qtl)", widthPct: 10, kind: "num" },
  { key: "value", header: "Value (₹)", widthPct: 14, kind: "num" },
  { key: "min", header: "Min (₹/Qtl)", widthPct: 8, kind: "num" },
  { key: "max", header: "Max (₹/Qtl)", widthPct: 8, kind: "num" },
  { key: "modal", header: "Modal avg (₹/Qtl)", widthPct: 10, kind: "num" },
  { key: "days", header: "Arrival days", widthPct: 9, kind: "num" },
  { key: "modalChange", header: "Modal change", widthPct: 8, kind: "num" },
  { key: "qtyChange", header: "Qty change", widthPct: 9, kind: "num" },
];

const PERIOD_COLS: Col[] = [
  { key: "periodLabel", header: "Period", widthPct: 17, kind: "text" },
  { key: "locationLabel", header: "Location", widthPct: 9, kind: "text" },
  { key: "commodityName", header: "Commodity", widthPct: 9, kind: "text" },
  { key: "qty", header: "Qty (Qtl)", widthPct: 8, kind: "num" },
  { key: "value", header: "Value (₹)", widthPct: 11, kind: "num" },
  { key: "min", header: "Min (₹/Qtl)", widthPct: 7, kind: "num" },
  { key: "max", header: "Max (₹/Qtl)", widthPct: 7, kind: "num" },
  { key: "modal", header: "Modal avg (₹/Qtl)", widthPct: 8, kind: "num" },
  { key: "days", header: "Arrival days", widthPct: 8, kind: "num" },
  { key: "modalChange", header: "Modal change", widthPct: 8, kind: "num" },
  { key: "qtyChange", header: "Qty change", widthPct: 8, kind: "num" },
];

function resolveTimesFonts(): { regular: string; bold: string } | null {
  const regular = ["C:\\Windows\\Fonts\\times.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"];
  const bold = ["C:\\Windows\\Fonts\\timesbd.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"];
  const regularPath = regular.find((p) => fs.existsSync(p));
  const boldPath = bold.find((p) => fs.existsSync(p));
  if (!regularPath || !boldPath) return null;
  return { regular: regularPath, bold: boldPath };
}

export function commodityReportCellText(row: CommodityReportRow, key: string): string {
  switch (key) {
    case "periodLabel":
      return row.periodLabel;
    case "locationLabel":
      return row.locationLabel;
    case "commodityName":
      return row.commodityName;
    case "qty":
      return formatIndianNumber(row.qtyQtl, 1);
    case "value":
      return formatIndianNumber(row.valueInr, 0);
    case "min":
      return row.minPrice == null ? "—" : formatIndianNumber(row.minPrice, 0);
    case "max":
      return row.maxPrice == null ? "—" : formatIndianNumber(row.maxPrice, 0);
    case "modal":
      return row.modalAvg == null ? "—" : formatIndianNumber(row.modalAvg, 2);
    case "days":
      return `${row.arrivalDays} / ${row.periodDays}`;
    case "modalChange":
      return formatChangePct(row.modalChangePct, true);
    case "qtyChange":
      return formatChangePct(row.qtyChangePct, true);
    default:
      return "";
  }
}

function generatedStamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}-${get("month")}-${get("year")} ${get("hour")}:${get("minute")}`;
}

export async function buildCommodityArrivalsPdf(args: {
  report: CommodityReportResult;
  view: View;
  rows: CommodityReportRow[];
  generatedBy: string;
}): Promise<Buffer> {
  const PDFDocument = await loadPdfDocumentConstructor();
  const fonts = resolveTimesFonts();
  const regular = fonts ? "TimesNewRoman" : "Times-Roman";
  const bold = fonts ? "TimesNewRoman-Bold" : "Times-Bold";
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: MARGIN,
    autoFirstPage: false,
    bufferPages: true,
  });
  if (fonts) {
    doc.registerFont(regular, fonts.regular);
    doc.registerFont(bold, fonts.bold);
  }

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const cols = args.view === "period" ? PERIOD_COLS : SUMMARY_COLS;
  const tableWidth = PAGE_W - MARGIN * 2;
  const widths = cols.map((col) => (col.widthPct / 100) * tableWidth);
  const periodName = args.report.period === "DateRange" ? "Date range" : args.report.period;
  const subtitle = `${args.report.locationLabel}, ${periodName}, ${formatDmy(args.report.from)} to ${formatDmy(args.report.to)}`;
  const footerLeft = `Generated on ${generatedStamp()} by ${args.generatedBy}`;
  const bottomLimit = PAGE_H - MARGIN - 22;

  const addPage = (first: boolean) => {
    doc.addPage();
    let y = MARGIN;
    if (first) {
      doc.font(bold).fontSize(FONT_SIZE).fillColor("#000000").text(BOARD, MARGIN, y, { width: tableWidth, align: "center" });
      y = doc.y + 2;
      doc.font(bold).fontSize(FONT_SIZE).text(TITLE, MARGIN, y, { width: tableWidth, align: "center" });
      y = doc.y + 2;
      doc.font(regular).fontSize(FONT_SIZE).text(subtitle, MARGIN, y, { width: tableWidth, align: "center" });
      y = doc.y + 6;
      doc.font(regular).fontSize(FONT_SIZE).text(args.report.basis, MARGIN, y, { width: tableWidth, align: "justify" });
      y = doc.y + 8;
    } else {
      doc.font(bold).fontSize(FONT_SIZE).fillColor("#000000").text(`${TITLE} — ${subtitle}`, MARGIN, y, {
        width: tableWidth,
        align: "left",
      });
      y = doc.y + 6;
    }
    return y;
  };

  const rowHeight = (values: string[], header: boolean) => {
    doc.font(header ? bold : regular).fontSize(FONT_SIZE);
    let max = FONT_SIZE + 6;
    values.forEach((value, i) => {
      const align = header ? "center" : cols[i]!.kind === "text" ? "justify" : "right";
      const h = doc.heightOfString(value || " ", { width: Math.max(8, widths[i]! - 6), align });
      if (h + 6 > max) max = h + 6;
    });
    return max;
  };

  const drawRow = (y: number, values: string[], header: boolean, fill?: string) => {
    const h = rowHeight(values, header);
    let x = MARGIN;
    values.forEach((value, i) => {
      const w = widths[i]!;
      if (fill) doc.save().rect(x, y, w, h).fill(fill).restore();
      doc.rect(x, y, w, h).strokeColor("#000000").lineWidth(0.4).stroke();
      doc.fillColor("#000000").font(header ? bold : regular).fontSize(FONT_SIZE);
      const align = header ? "center" : cols[i]!.kind === "text" ? "justify" : "right";
      doc.text(value, x + 3, y + 3, { width: w - 6, align });
      x += w;
    });
    return y + h;
  };

  const headers = cols.map((col) => col.header);
  let y = addPage(true);

  if (args.rows.length === 0) {
    doc.font(regular).fontSize(FONT_SIZE).fillColor("#000000").text("No rows to export for this selection.", MARGIN, y, {
      width: tableWidth,
      align: "left",
    });
  } else {
    const paintHeader = () => {
      y = drawRow(y, headers, true, "#D9D9D9");
    };
    paintHeader();
    for (const row of args.rows) {
      const values = cols.map((col) => cellTextSafe(row, col.key));
      const h = rowHeight(values, false);
      if (y + h > bottomLimit) {
        y = addPage(false);
        paintHeader();
      }
      y = drawRow(y, values, false);
    }
    const totalQty = args.rows.reduce((sum, row) => sum + row.qtyQtl, 0);
    const totalValue = args.rows.reduce((sum, row) => sum + row.valueInr, 0);
    const totalValues = cols.map((col, index) => {
      if (index === 0) return "Total";
      if (col.key === "qty") return formatIndianNumber(totalQty, 1);
      if (col.key === "value") return formatIndianNumber(Math.round(totalValue), 0);
      return "";
    });
    const totalH = rowHeight(totalValues, true);
    if (y + totalH > bottomLimit) {
      y = addPage(false);
      paintHeader();
    }
    drawRow(y, totalValues, true, "#F2F2F2");
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const previousBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const footerY = PAGE_H - MARGIN - 12;
    doc.moveTo(MARGIN, footerY - 4).lineTo(PAGE_W - MARGIN, footerY - 4).strokeColor("#000000").lineWidth(0.6).stroke();
    doc.font(regular).fontSize(FONT_SIZE).fillColor("#000000");
    doc.text(footerLeft, MARGIN, footerY, { width: tableWidth * 0.72, align: "left", lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, MARGIN, footerY, { width: tableWidth, align: "right", lineBreak: false });
    doc.page.margins.bottom = previousBottom;
  }

  doc.end();
  return done;
}

function cellTextSafe(row: CommodityReportRow, key: string): string {
  return commodityReportCellText(row, key);
}
