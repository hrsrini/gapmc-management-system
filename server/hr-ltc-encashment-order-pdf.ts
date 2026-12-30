import PDFDocument from "pdfkit";
import fs from "node:fs";
import { db } from "./db";
import { employees, leaveRequests, employeeLeaveBalances, yards } from "@shared/db-schema";
import { eq, and } from "drizzle-orm";
import {
  buildDefaultSanctionCopyTo,
  buildSanctionBalanceCertificateParagraph,
  buildSanctionContinuationParagraph,
  classifyLeaveYardKind,
  applySalutationsToCopyToLines,
  ensureSanctionCopyToTrailers,
  employeeMrHonorific,
  type LeaveYardKind,
} from "@shared/hr-leave-display";
import { todayYmdIst } from "@shared/premises-allocation";
import { getMergedSystemConfig } from "./system-config";
import { readUploadedLeaveOrderSignatureBuffer } from "./leave-signature-storage";
import {
  formatLeaveCopyToLine,
  formatLeaveOrderDate,
  formatLeaveOrderDateToday,
  resolveLeaveApplicationDateFromAudit,
  resolveLeaveOrderDateFromAudit,
} from "./hr-leave-pdf-shared";
import { ensureEmployeeServiceBookNo, getNextFileNo } from "./hr-leave-sanction-order-pdf";
import { LTC_ENCASHMENT_REQUIRED_DAYS } from "@shared/hr-ltc-encashment";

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

function isHeadOfficeYard(y: { type?: string | null; name?: string | null; code?: string | null } | undefined): boolean {
  if (!y) return false;
  if (String(y.type ?? "").trim().toUpperCase() === "HO") return true;
  const name = String(y.name ?? "").toLowerCase();
  const code = String(y.code ?? "").toLowerCase();
  return name.includes("head office") || code === "ho" || code.startsWith("ho-");
}

export interface GeneratedLtcEncashmentOrderResult {
  buffer: Buffer;
  orderNo: string;
  orderDate: string;
}

/**
 * Generate Order 2 (`LTC_Leave_Encashment_Order.pdf`) per Part D of the specification.
 * Reuses the GAPLMB/<SB>/ADM-<YEAR>/<SEQ> series when not already assigned.
 */
export async function generateLtcLeaveEncashmentOrderPdf(
  leaveRequestId: string,
  opts?: {
    revisedBalanceDays?: number;
    existingOrderNo?: string | null;
    existingOrderDate?: string | null;
  },
): Promise<GeneratedLtcEncashmentOrderResult> {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveRequestId)).limit(1);
  if (!lr) throw new Error("Leave request not found");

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
    lr.generatedEncashmentOrderNo?.trim() ||
    (await getNextFileNo(serviceBookNo, year));
  const orderDate =
    opts?.existingOrderDate?.trim() ||
    lr.generatedEncashmentOrderDate?.trim() ||
    todayYmd;

  // Resolve yard / location
  const allYards = await db.select().from(yards);
  const primaryYard = allYards.find((y) => y.id === emp.yardId);
  const primaryLocationName = primaryYard?.name || "Head Office";
  const yardIsHo = isHeadOfficeYard(primaryYard);

  // Resolve application date & Order 1 date
  let applicationDated = String(lr.appliedAt ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(applicationDated)) {
    applicationDated = (await resolveLeaveApplicationDateFromAudit(lr.id)) || lr.fromDate;
  }
  let order1Date = String(lr.orderDate ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(order1Date)) {
    order1Date = (await resolveLeaveOrderDateFromAudit(lr.id)) || orderDate;
  }

  // Revised Earned Leave balance (after 10-day deduction)
  let revisedBalance = opts?.revisedBalanceDays;
  if (revisedBalance == null) {
    const [balRow] = await db
      .select()
      .from(employeeLeaveBalances)
      .where(and(eq(employeeLeaveBalances.employeeId, emp.id), eq(employeeLeaveBalances.leaveType, "EL")))
      .limit(1);
    revisedBalance = balRow ? Number(balRow.balanceDays ?? 0) + Number(balRow.setOffDays ?? 0) : 0;
  }

  const empName = [emp.firstName, emp.middleName, emp.surname].filter(Boolean).join(" ").trim() || emp.empId || emp.id;
  const honorific = employeeMrHonorific(emp.gender, emp.maritalStatus);
  const encashDays = Number(lr.encashmentDays ?? LTC_ENCASHMENT_REQUIRED_DAYS) || LTC_ENCASHMENT_REQUIRED_DAYS;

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

    // Board Header
    doc.font(fontBold).fontSize(12).text("GOA AGRICULTURAL PRODUCE AND LIVESTOCK MARKETING BOARD", {
      align: "center",
    });
    doc.font(fontReg).fontSize(9.5).text("(Statutory Body under the Government of Goa)", { align: "center" });
    doc.font(fontReg).fontSize(9.5).text("Arlem, Raia, Salcete, Goa – 403 720", { align: "center" });
    doc.moveDown(0.5);
    doc.moveTo(leftX, doc.y).lineTo(leftX + contentW, doc.y).stroke();
    doc.moveDown(0.5);

    // Order No & Date line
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

    // Title
    doc.font(fontBold).fontSize(12).text("O R D E R", leftX, doc.y, { align: "center", underline: true });
    doc.moveDown(0.7);

    const writeJustified = (text: string, gap = 0.45) => {
      doc.font(fontReg).fontSize(10.5).text(text, leftX, doc.y, {
        width: contentW,
        align: "justify",
      });
      doc.moveDown(gap);
    };

    // READ clause (Items 1, 2, 3 per Part D2)
    doc.font(fontBold).fontSize(10.5).text("READ: -", leftX, doc.y);
    doc.moveDown(0.2);

    const readItems = [
      `1. Leave application of ${honorific} ${empName}, ${emp.designation || "Employee"}, ${primaryLocationName}, dated ${formatLeaveOrderDate(applicationDated)}.`,
      `2. Leave Order No. ${lr.fileNo?.trim() || "—"} dated ${formatLeaveOrderDate(order1Date)}.`,
      `3. LTC Sanction Order No. ${lr.ltcOrderNo?.trim() || "—"} dated ${formatLeaveOrderDate(lr.ltcOrderDate || orderDate)}.`,
    ];
    for (const item of readItems) {
      doc.font(fontReg).fontSize(10.5).text(item, leftX + 14, doc.y, {
        width: contentW - 14,
        align: "justify",
      });
      doc.moveDown(0.2);
    }
    doc.moveDown(0.4);

    // LTC Approval & Encashment Sanction paragraph (replaces "has been received", no repeated EL grant)
    writeJustified(
      `The LTC application has been approved and Leave Encashment for a period of ${encashDays} days has been sanctioned.`,
      0.45,
    );

    // Continuation paragraph (same as Order 1)
    writeJustified(
      buildSanctionContinuationParagraph({
        gender: emp.gender,
        maritalStatus: emp.maritalStatus,
        empName,
        designation: emp.designation,
      }),
      0.45,
    );

    // Certified balance (revised balance after 10-day deduction, without "(+10)")
    writeJustified(
      buildSanctionBalanceCertificateParagraph({
        leaveTypeLabel: "Earned Leave",
        leaveType: "EL",
        balanceAfter: revisedBalance,
        setOffDaysAfter: 0,
        toDate: lr.toDate || orderDate,
      }),
      0.8,
    );

    // Signature block (Secretary's signature from config, same as Order 1)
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

    // To / Copy To lines (same as Order 1)
    doc.font(fontBold).fontSize(10).text("To,", leftX, doc.y);
    doc
      .font(fontReg)
      .fontSize(10)
      .text(`${honorific} ${empName}, ${emp.designation || "Employee"}, ${primaryLocationName}.`, leftX + 18, doc.y);
    doc.moveDown(0.45);

    const yardKind: LeaveYardKind = classifyLeaveYardKind(primaryYard ?? {});
    const defaultCopyTo = buildDefaultSanctionCopyTo({
      gender: emp.gender,
      maritalStatus: emp.maritalStatus,
      empName,
      yardKind,
      primaryLocation: primaryLocationName,
      section: emp.section,
    });
    const copyToLines = ensureSanctionCopyToTrailers(
      applySalutationsToCopyToLines(defaultCopyTo, [{ name: empName, gender: emp.gender, maritalStatus: emp.maritalStatus }]),
    );
    if (copyToLines.length > 0) {
      doc.font(fontBold).fontSize(10).text("Copy to:", leftX, doc.y);
      for (let i = 0; i < copyToLines.length; i++) {
        const formatted = formatLeaveCopyToLine(copyToLines[i]!);
        doc.font(fontReg).fontSize(9.5).text(formatted, leftX + 18, doc.y, { width: contentW - 18 });
      }
    }

    doc.end();
  });

  return { buffer, orderNo, orderDate };
}
