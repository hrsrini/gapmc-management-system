import ExcelJS from "exceljs";
import { licenceAddressDisplay, licenceContactNumberDisplay } from "@shared/licence-holder-report";

export interface LicenceHolderReportRow {
  firmName: string | null;
  licenceNo: string | null;
  validTo: string | null;
  address: string | null;
  mobile: string | null;
  yardName: string;
}

const HEADERS = [
  { title: "Sr. No.", width: 8 },
  { title: "Name of the License Holder", width: 48 },
  { title: "License Number", width: 16 },
  { title: "License Valid Till", width: 18 },
  { title: "Complete Address", width: 60 },
  { title: "Contact Number", width: 18 },
  { title: "Name of the Yard", width: 28 },
];
const HEADER_ROW = 4;

/** Real Excel date (so the column sorts and filters as dates); other text is kept as it is. */
function validTillCell(value: string | null): Date | string {
  const text = String(value ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : text;
}

export async function buildLicenceHolderWorkbook(args: {
  rows: LicenceHolderReportRow[];
  yardLabel: string;
  search: string;
  /** DD-MM-YYYY */
  generatedOn: string;
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GAPMC";
  const sheet = workbook.addWorksheet("License Holders");

  const lastCol = HEADERS.length;
  sheet.mergeCells(1, 1, 1, lastCol);
  sheet.mergeCells(2, 1, 2, lastCol);
  sheet.getCell(1, 1).value = "Goa Agricultural Produce and Livestock Marketing Board";
  sheet.getCell(2, 1).value = [
    "List of License Holders",
    `Yard: ${args.yardLabel}`,
    ...(args.search ? [`Search: ${args.search}`] : []),
    `As on ${args.generatedOn}`,
    `Total: ${args.rows.length}`,
  ].join("  |  ");
  sheet.getCell(1, 1).font = { bold: true, size: 14 };
  sheet.getCell(2, 1).font = { size: 11 };

  const border = {
    top: { style: "thin" as const },
    left: { style: "thin" as const },
    bottom: { style: "thin" as const },
    right: { style: "thin" as const },
  };

  HEADERS.forEach((h, i) => {
    sheet.getColumn(i + 1).width = h.width;
    const cell = sheet.getCell(HEADER_ROW, i + 1);
    cell.value = h.title;
    cell.font = { bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
    cell.border = border;
  });

  args.rows.forEach((r, i) => {
    const row = sheet.getRow(HEADER_ROW + 1 + i);
    row.values = [
      i + 1,
      String(r.firmName ?? "").trim(),
      String(r.licenceNo ?? "").trim(),
      validTillCell(r.validTo),
      licenceAddressDisplay(r.address),
      licenceContactNumberDisplay(r.mobile),
      r.yardName,
    ];
    for (let c = 1; c <= lastCol; c++) {
      const cell = row.getCell(c);
      const centred = c === 1 || c === 3 || c === 4 || c === 6;
      cell.alignment = { horizontal: centred ? "center" : "left", vertical: "top", wrapText: true };
      cell.border = border;
    }
    row.getCell(4).numFmt = "dd-mm-yyyy";
  });

  sheet.views = [{ state: "frozen", ySplit: HEADER_ROW }];
  sheet.autoFilter = {
    from: { row: HEADER_ROW, column: 1 },
    to: { row: HEADER_ROW + args.rows.length, column: lastCol },
  };
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${HEADER_ROW}:${HEADER_ROW}`,
  };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
