import ExcelJS from "exceljs";
import {
  formatDmy,
  type CommodityReportResult,
  type CommodityReportRow,
} from "@shared/commodity-arrivals-report";

const BOARD = "Goa Agricultural Produce and Livestock Marketing Board";
const TITLE = "Commodity Arrivals and Price Trend Report";

type View = "summary" | "period";

const SUMMARY_HEADERS = [
  "Location",
  "Commodity",
  "Qty (Qtl)",
  "Value (₹)",
  "Min (₹/Qtl)",
  "Max (₹/Qtl)",
  "Modal avg (₹/Qtl)",
  "Arrival days",
  "Modal change",
  "Qty change",
];

const PERIOD_HEADERS = ["Period", ...SUMMARY_HEADERS];

function applyBase(cell: ExcelJS.Cell, align: "left" | "right" | "center" | "justify", bold = false) {
  cell.font = { name: "Times New Roman", size: 12, bold };
  cell.alignment = { horizontal: align, vertical: "middle", wrapText: true };
}

function writeSheet(
  sheet: ExcelJS.Worksheet,
  report: CommodityReportResult,
  view: View,
  rows: CommodityReportRow[],
) {
  const headers = view === "period" ? PERIOD_HEADERS : SUMMARY_HEADERS;
  const lastCol = headers.length;
  const periodName = report.period === "DateRange" ? "Date range" : report.period;
  const subtitle = `${report.locationLabel}, ${periodName}, ${formatDmy(report.from)} to ${formatDmy(report.to)}`;

  sheet.mergeCells(1, 1, 1, lastCol);
  sheet.mergeCells(2, 1, 2, lastCol);
  sheet.mergeCells(3, 1, 3, lastCol);
  sheet.getCell(1, 1).value = BOARD;
  sheet.getCell(2, 1).value = `${TITLE} — ${subtitle}`;
  sheet.getCell(3, 1).value = report.basis;
  applyBase(sheet.getCell(1, 1), "center", true);
  applyBase(sheet.getCell(2, 1), "center", true);
  applyBase(sheet.getCell(3, 1), "justify");
  sheet.getRow(3).height = 78;

  headers.forEach((header, index) => {
    const cell = sheet.getCell(5, index + 1);
    cell.value = header;
    applyBase(cell, "center", true);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
  });

  rows.forEach((row, rowIndex) => {
    const excelRow = 6 + rowIndex;
    const values: Array<string | number | null> =
      view === "period"
        ? [
            row.periodLabel,
            row.locationLabel,
            row.commodityName,
            row.qtyQtl,
            row.valueInr,
            row.minPrice,
            row.maxPrice,
            row.modalAvg,
            `${row.arrivalDays} / ${row.periodDays}`,
            row.modalChangePct == null ? null : row.modalChangePct / 100,
            row.qtyChangePct == null ? null : row.qtyChangePct / 100,
          ]
        : [
            row.locationLabel,
            row.commodityName,
            row.qtyQtl,
            row.valueInr,
            row.minPrice,
            row.maxPrice,
            row.modalAvg,
            `${row.arrivalDays} / ${row.periodDays}`,
            row.modalChangePct == null ? null : row.modalChangePct / 100,
            row.qtyChangePct == null ? null : row.qtyChangePct / 100,
          ];
    values.forEach((value, colIndex) => {
      const cell = sheet.getCell(excelRow, colIndex + 1);
      cell.value = value == null ? null : value;
      const header = headers[colIndex]!;
      const textCol = header === "Period" || header === "Location" || header === "Commodity" || header === "Arrival days";
      applyBase(cell, textCol ? "justify" : "right");
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      if (header === "Qty (Qtl)") cell.numFmt = "#,##,##0.0";
      if (header === "Value (₹)" || header.startsWith("Min") || header.startsWith("Max")) cell.numFmt = "#,##,##0";
      if (header.startsWith("Modal avg")) cell.numFmt = "#,##,##0.00";
      if (header === "Modal change" || header === "Qty change") cell.numFmt = "+0.0%;-0.0%;0.0%";
    });
  });

  const totalRow = 6 + rows.length;
  const qtyCol = view === "period" ? 4 : 3;
  const valueCol = view === "period" ? 5 : 4;
  const firstData = 6;
  const lastData = Math.max(5, 5 + rows.length);
  headers.forEach((_, colIndex) => {
    const cell = sheet.getCell(totalRow, colIndex + 1);
    applyBase(cell, colIndex + 1 === qtyCol || colIndex + 1 === valueCol ? "right" : "justify", true);
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
  });
  sheet.getCell(totalRow, 1).value = "Total";
  if (rows.length > 0) {
    const qtyLetter = sheet.getColumn(qtyCol).letter;
    const valueLetter = sheet.getColumn(valueCol).letter;
    sheet.getCell(totalRow, qtyCol).value = { formula: `SUM(${qtyLetter}${firstData}:${qtyLetter}${lastData})` };
    sheet.getCell(totalRow, valueCol).value = { formula: `SUM(${valueLetter}${firstData}:${valueLetter}${lastData})` };
    sheet.getCell(totalRow, qtyCol).numFmt = "#,##,##0.0";
    sheet.getCell(totalRow, valueCol).numFmt = "#,##,##0";
  }

  sheet.views = [{ state: "frozen", ySplit: 5 }];
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: lastCol } };
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    printTitlesRow: "5:5",
  };
  headers.forEach((_, index) => {
    sheet.getColumn(index + 1).width = index === 0 && view === "period" ? 28 : 16;
  });
  sheet.getRow(1).height = 18;
  sheet.getRow(2).height = 18;
}

export async function buildCommodityArrivalsWorkbook(args: {
  report: CommodityReportResult;
  summaryRows: CommodityReportRow[];
  periodRows: CommodityReportRow[];
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GAPMC";
  const summary = workbook.addWorksheet("Summary");
  const period = workbook.addWorksheet("Period-wise");
  writeSheet(summary, args.report, "summary", args.summaryRows);
  writeSheet(period, args.report, "period", args.periodRows);
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
