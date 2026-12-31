import PDFDocument from "pdfkit";
import fs from "node:fs";
import { db } from "./db";
import { employees, leaveRequests, yards } from "@shared/db-schema";
import { eq } from "drizzle-orm";
import {
  employeeMrHonorific,
  isNextYearEntitlementLeave,
  isPastYearEntitlementLeave,
  leaveDaysInWords,
} from "@shared/hr-leave-display";
import { todayYmdIst } from "@shared/premises-allocation";
import { getMergedSystemConfig } from "./system-config";
import { readUploadedLeaveOrderSignatureBuffer } from "./leave-signature-storage";
import { formatLeaveOrderDate, formatLeaveOrderDateToday } from "./hr-leave-pdf-shared";
import { ensureEmployeeServiceBookNo, getNextFileNo } from "./hr-leave-sanction-order-pdf";

const LEAVE_TYPE_LABELS: Record<string, string> = {
  EL: "Earned Leave",
  HPL: "Half Pay Leave",
  COMMUTED: "Commuted Leave",
  CL: "Casual Leave",
  RH: "Restricted Holiday",
  SPL_H: "Special Holiday",
  ML: "Maternity Leave",
  PL: "Paternity Leave",
  EOL: "Extraordinary Leave",
  CCL: "Child Care Leave",
};

const FONT_REGULAR = "SanctionBody";
const FONT_BOLD = "SanctionBody-Bold";

function resolveSanctionFonts(): { regular: string; bold: string } | null {
  const pairs: Array<[string, string]> = [
    ["C:\\Windows\\Fonts\\calibri.ttf", "C:\\Windows\\Fonts\\calibrib.ttf"],
    ["/usr/share/fonts/truetype/msttcorefonts/Calibri.ttf", "/usr/share/fonts/truetype/msttcorefonts/CalibriBold.ttf"],
    ["/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf", "/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf"],
  ];
  for (const [regular, bold] of pairs) {
    if (fs.existsSync(regular) && fs.existsSync(bold)) return { regular, bold };
  }
  return null;
}

export async function generateLeaveCancellationOrderPdf(
  leaveRequestId: string,
  opts?: { existingOrderNo?: string | null; existingOrderDate?: string | null },
): Promise<{ buffer: Buffer; orderNo: string; orderDate: string }> {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveRequestId)).limit(1);
  if (!lr) throw new Error("Leave request not found");
  if (lr.status !== "Cancelled") throw new Error("Cancellation order is only for Cancelled leave");

  const [emp] = await db.select().from(employees).where(eq(employees.id, lr.employeeId)).limit(1);
  if (!emp) throw new Error("Employee not found");

  const cfg = await getMergedSystemConfig();
  const signatoryName = cfg.leave_order_signatory_name || "Secretary";
  const signatoryDesig = (cfg.leave_order_signatory_designation || "Secretary").toUpperCase();

  const serviceBookNo = await ensureEmployeeServiceBookNo(emp.id, emp.serviceBookNo);
  const todayYmd = todayYmdIst();
  const year = Number(todayYmd.slice(0, 4));

  const orderNo =
    opts?.existingOrderNo?.trim() ||
    lr.cancellationOrderNo?.trim() ||
    (await getNextFileNo(serviceBookNo, year));
  const orderDate =
    opts?.existingOrderDate?.trim() ||
    lr.cancellationOrderDate?.trim() ||
    todayYmd;

  let primaryLocationName = "Head Office";
  if (emp.yardId) {
    const [yard] = await db.select().from(yards).where(eq(yards.id, emp.yardId)).limit(1);
    if (yard?.name) primaryLocationName = yard.name;
  } else if (emp.locationPosted?.trim()) {
    primaryLocationName = emp.locationPosted.trim();
  }

  const empName = `${emp.firstName} ${emp.middleName ?? ""} ${emp.surname}`.replace(/\s+/g, " ").trim();
  const honorific = employeeMrHonorific(emp.gender, emp.maritalStatus);
  const leaveTypeLabel = LEAVE_TYPE_LABELS[lr.leaveType] ?? lr.leaveType;
  const debitDays = Number(lr.debitDays ?? 0) || 1;
  // CL / RH / Special Holiday approved ahead of its year and cancelled before the 1 January credit: nothing was taken, so nothing is returned.
  const notYetDebited =
    isNextYearEntitlementLeave(lr.leaveType, lr.fromDate, orderDate) &&
    lr.debitFromBalanceDays != null &&
    Number(lr.debitFromSetOffDays ?? 0) + Number(lr.debitFromBalanceDays) === 0;
  const daysWord = leaveDaysInWords(debitDays);
  const fromDisp = formatLeaveOrderDate(lr.fromDate);
  const toDisp = formatLeaveOrderDate(lr.toDate);
  const periodText =
    lr.fromDate === lr.toDate
      ? `on ${fromDisp}`
      : `from ${fromDisp} to ${toDisp}`;

  const sigBuf = await readUploadedLeaveOrderSignatureBuffer();
  const fonts = resolveSanctionFonts();

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 54 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const fontReg = fonts ? FONT_REGULAR : "Helvetica";
    const fontBold = fonts ? FONT_BOLD : "Helvetica-Bold";
    if (fonts) {
      doc.registerFont(FONT_REGULAR, fonts.regular);
      doc.registerFont(FONT_BOLD, fonts.bold);
    }

    const leftX = 54;
    const contentW = doc.page.width - 108;

    doc.font(fontBold).fontSize(12).text("GOA AGRICULTURAL PRODUCE AND LIVESTOCK MARKETING BOARD", {
      align: "center",
    });
    doc.font(fontReg).fontSize(9.5).text("(Statutory Body under the Government of Goa)", { align: "center" });
    doc.font(fontReg).fontSize(9.5).text("Arlem, Raia, Salcete, Goa – 403 720", { align: "center" });
    doc.moveDown(0.5);
    doc.moveTo(leftX, doc.y).lineTo(leftX + contentW, doc.y).stroke();
    doc.moveDown(0.5);

    const yOrderLine = doc.y;
    doc.font(fontBold).fontSize(10.5).text(`No. ${orderNo}`, leftX, yOrderLine, { width: contentW * 0.65 });
    doc
      .font(fontBold)
      .fontSize(10.5)
      .text(`Dated: ${formatLeaveOrderDate(orderDate) || formatLeaveOrderDateToday()}`, leftX + contentW * 0.65, yOrderLine, {
        width: contentW * 0.35,
        align: "right",
      });
    doc.moveDown(0.7);

    doc.font(fontBold).fontSize(12).text("O R D E R", leftX, doc.y, { align: "center", underline: true });
    doc.moveDown(0.7);

    const writeJustified = (text: string, gap = 0.45) => {
      doc.font(fontReg).fontSize(10.5).text(text, leftX, doc.y, { width: contentW, align: "justify" });
      doc.moveDown(gap);
    };

    doc.font(fontBold).fontSize(10.5).text("READ: -", leftX, doc.y);
    doc.moveDown(0.2);
    doc.font(fontReg).fontSize(10.5).text(
      `1. Leave Order No. ${lr.fileNo?.trim() || "—"} dated ${formatLeaveOrderDate(lr.orderDate || "") || "—"}.`,
      leftX + 14,
      doc.y,
      { width: contentW - 14, align: "justify" },
    );
    doc.moveDown(0.2);
    doc.font(fontReg).fontSize(10.5).text(
      `2. Leave application of ${honorific} ${empName}, ${emp.designation || "Employee"}, ${primaryLocationName}.`,
      leftX + 14,
      doc.y,
      { width: contentW - 14, align: "justify" },
    );
    doc.moveDown(0.55);

    writeJustified(
      `Sanction accorded vide Order No. ${lr.fileNo?.trim() || "—"} dated ${formatLeaveOrderDate(lr.orderDate || "") || "—"} ` +
        `for grant of ${daysWord} day(s) ${leaveTypeLabel} ${periodText} to ${honorific} ${empName}, ` +
        `${emp.designation || "Employee"}, working at ${primaryLocationName}, is hereby cancelled.`,
      0.45,
    );

    writeJustified(
      notYetDebited
        ? `Consequent upon cancellation of the above leave, ${debitDays} day(s) of ${leaveTypeLabel} ` +
            `shall not be debited to the leave account of the employee for the year ${lr.fromDate.slice(0, 4)}.`
        : `Consequent upon cancellation of the above leave, ${debitDays} day(s) of ${leaveTypeLabel} ` +
            `has/have been credited back to the leave account of the employee` +
            // Cancelled after its year closed: the days return to that year, not the current balance.
            `${isPastYearEntitlementLeave(lr.leaveType, lr.fromDate, orderDate) ? ` for the year ${lr.fromDate.slice(0, 4)}` : ""}.`,
      0.45,
    );

    if (lr.cancelReason?.trim()) {
      writeJustified(`Reason: ${lr.cancelReason.trim()}`, 0.55);
    }

    const sigRightX = leftX + contentW - 180;
    if (sigBuf) {
      try {
        doc.image(sigBuf, sigRightX + 35, doc.y, { fit: [110, 42] });
        doc.moveDown(2.6);
      } catch {
        doc.moveDown(1.8);
      }
    } else {
      doc.moveDown(1.8);
    }
    doc.font(fontBold).fontSize(10.5).text(`(${signatoryName})`, sigRightX, doc.y, { width: 180, align: "center" });
    doc.font(fontBold).fontSize(10).text(signatoryDesig, sigRightX, doc.y, { width: 180, align: "center" });
    doc.moveDown(0.9);

    doc.font(fontBold).fontSize(10).text("To,", leftX, doc.y);
    doc.font(fontReg).fontSize(10).text(`${honorific} ${empName}, ${emp.designation || "Employee"}, ${primaryLocationName}.`, leftX + 18, doc.y);
    doc.moveDown(0.45);
    doc.font(fontBold).fontSize(10).text("Copy to:", leftX, doc.y);
    doc.font(fontReg).fontSize(9.5).text("1. Accounts Section for information", leftX + 18, doc.y);
    doc.font(fontReg).fontSize(9.5).text("2. Personal File", leftX + 18, doc.y);

    doc.end();
  });

  return { buffer, orderNo, orderDate };
}
