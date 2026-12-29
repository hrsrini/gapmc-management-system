/**
 * Printable leave application PDFs — specimen-aligned layouts per leave type.
 * Form-1 (CCS Leave Rules 1972 Rule 14): EL / HPL / COMMUTED / ML / PL / EOL / CCL
 * Short letter: CL / RH / SPL_H
 */
import PDFDocument from "pdfkit";
import { and, desc, eq, notInArray } from "drizzle-orm";
import {
  formatLeaveOrderDateDisplay,
  formatLeaveStampIst,
  formatLeaveStampLine,
  GAPLMB_LEAVE_OFFICE_ADDRESS,
  isNextYearEntitlementLeave,
  isPastYearEntitlementLeave,
  leaveBalanceDisplayLabel,
  leaveTypeDisplayName,
  formatSanctionLeaveDatesPhrase,
} from "@shared/hr-leave-display";
import { db } from "./db";
import { employees, leaveRequests, employeeLeaveBalances, yards, users } from "@shared/db-schema";
import {
  resolveLeaveApplicationDateFromAudit,
  resolveLeaveApprovedAt,
  resolveLeaveEnteredAt,
  resolveLeaveVerifiedAt,
  resolveLeaveVerifiedDateFromAudit,
} from "./hr-leave-pdf-shared";

export const LEAVE_TYPE_LABELS: Record<string, string> = {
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

function stampDateAndTime(iso: string | null | undefined, fallbackDate?: string | null): string {
  const stamp = formatLeaveStampIst(iso);
  if (stamp) return `${stamp.date}    Time: ${stamp.time}`;
  return fmtDate(fallbackDate);
}

const SHORT_FORM_TYPES = new Set(["CL", "RH", "SPL_H"]);

/**
 * Form-1 item 9 (Rule 14): leave types that share a common "last leave" history.
 * When applying for any of these, show the most recent leave among any of these types
 * (not necessarily the same type as the current application).
 */
const FORM1_LAST_LEAVE_GROUP = new Set([
  "EL",
  "COMMUTED",
  "PL",
  "ML",
  "EOL",
  "CCL",
  "HPL",
]);

/**
 * Short-form types: item-9 style "last leave" must be the same leave type only
 * (e.g. applying for CL → most recent CL only).
 */
const SAME_TYPE_LAST_LEAVE_GROUP = new Set(["CL", "RH", "SPL_H"]);

function empDisplayName(emp: {
  firstName: string;
  middleName?: string | null;
  surname: string;
}): string {
  return `${emp.firstName} ${emp.middleName ?? ""} ${emp.surname}`.replace(/\s+/g, " ").trim();
}

function payLine(emp: { basicPayInr?: number | null; payLevel?: number | null }): string {
  const parts: string[] = [];
  if (emp.basicPayInr != null && Number.isFinite(Number(emp.basicPayInr))) {
    parts.push(`Rs. ${Number(emp.basicPayInr).toLocaleString("en-IN")}/-`);
  }
  if (emp.payLevel != null) parts.push(`(Pay Matrix Level ${emp.payLevel})`);
  return parts.length ? parts.join(" ") : "Rs. ___________/- (Pay Matrix Level ___)";
}

function fmtDate(iso: string | null | undefined): string {
  return formatLeaveOrderDateDisplay(iso) || "—";
}

/** Inclusive calendar days for Form-1 / short-app period display (not balance debit). */
function inclusiveCalendarDays(fromDate: string, toDate: string): number {
  const d0 = Date.parse(`${fromDate.slice(0, 10)}T12:00:00`);
  const d1 = Date.parse(`${toDate.slice(0, 10)}T12:00:00`);
  if (!Number.isFinite(d0) || !Number.isFinite(d1) || d1 < d0) return 0;
  return Math.round((d1 - d0) / 86400000) + 1;
}

function blankOr(value: string | null | undefined, blank = "_______________"): string {
  const t = String(value ?? "").trim();
  return t || blank;
}

/**
 * Whether a prior approved leave may appear as Form-1 item 9 for the leave type being applied.
 * - Group 1 (EL, COMMUTED, PL, ML, EOL, CCL, HPL): any prior leave in that same group.
 * - Group 2 (CL, RH, SPL_H): only prior leave of the exact same type.
 */
function priorLeaveMatchesAppliedType(appliedLeaveType: string, priorLeaveType: string): boolean {
  const applied = String(appliedLeaveType ?? "").trim().toUpperCase();
  const prior = String(priorLeaveType ?? "").trim().toUpperCase();
  if (!applied || !prior) return false;
  if (FORM1_LAST_LEAVE_GROUP.has(applied)) {
    return FORM1_LAST_LEAVE_GROUP.has(prior);
  }
  if (SAME_TYPE_LAST_LEAVE_GROUP.has(applied)) {
    return prior === applied;
  }
  // Unknown types: fall back to same-type only.
  return prior === applied;
}

/**
 * Form-1 item 9: prior completed leave only, filtered by applied leave-type rules.
 * Excludes this application and its entire revision family (original + revisions),
 * and ignores leave that ended on or after this application's submission date.
 */
async function lastLeaveSummary(
  employeeId: string,
  excludeId: string,
  opts: {
    applicationDate?: string | null;
    revisedFromLeaveId?: string | null;
    /** Leave type of the application being printed (drives item-9 filter). */
    leaveType?: string | null;
  },
): Promise<string> {
  const allForEmp = await db
    .select({
      id: leaveRequests.id,
      revisedFromLeaveId: leaveRequests.revisedFromLeaveId,
      supersededByLeaveId: leaveRequests.supersededByLeaveId,
    })
    .from(leaveRequests)
    .where(eq(leaveRequests.employeeId, employeeId));

  const excludeIds = new Set<string>([excludeId]);
  if (opts.revisedFromLeaveId) excludeIds.add(String(opts.revisedFromLeaveId).trim());

  let grew = true;
  while (grew) {
    grew = false;
    for (const r of allForEmp) {
      const id = r.id;
      const parent = r.revisedFromLeaveId ? String(r.revisedFromLeaveId).trim() : "";
      const child = r.supersededByLeaveId ? String(r.supersededByLeaveId).trim() : "";
      if (excludeIds.has(id)) {
        if (parent && !excludeIds.has(parent)) {
          excludeIds.add(parent);
          grew = true;
        }
        if (child && !excludeIds.has(child)) {
          excludeIds.add(child);
          grew = true;
        }
      } else if (parent && excludeIds.has(parent)) {
        excludeIds.add(id);
        grew = true;
      } else if (child && excludeIds.has(child)) {
        excludeIds.add(id);
        grew = true;
      }
    }
  }

  const cutoff = String(opts.applicationDate ?? "").trim().slice(0, 10);
  const appliedType = String(opts.leaveType ?? "").trim().toUpperCase();
  const excludeList = [...excludeIds];
  const whereClause =
    excludeList.length > 0
      ? and(
          eq(leaveRequests.employeeId, employeeId),
          eq(leaveRequests.status, "Approved"),
          notInArray(leaveRequests.id, excludeList),
        )
      : and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, "Approved"));
  const rows = await db.select().from(leaveRequests).where(whereClause).orderBy(desc(leaveRequests.toDate));

  const last = rows.find((r) => {
    if (appliedType && !priorLeaveMatchesAppliedType(appliedType, r.leaveType)) return false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) {
      // Must have ended before this application was submitted (not same-chain / later revisions).
      return String(r.toDate).slice(0, 10) < cutoff;
    }
    return true;
  });
  if (!last) return "N.A.";
  const label = leaveTypeDisplayName(last.leaveType);
  // Period display uses calendar days (not HPL 2× debit / zero-debit types like PL/EOL).
  const daysNum = inclusiveCalendarDays(last.fromDate, last.toDate);
  const singleDay = last.fromDate === last.toDate || daysNum === 1;
  if (singleDay) {
    return `1 day ${label} on ${fmtDate(last.fromDate)}`;
  }
  return `${daysNum} days of ${label} w.e.f. ${fmtDate(last.fromDate)} to ${fmtDate(last.toDate)}`;
}

async function balanceHint(employeeId: string, leaveType: string): Promise<string> {
  const balType = leaveType === "COMMUTED" ? "HPL" : leaveType;
  const [bal] = await db
    .select()
    .from(employeeLeaveBalances)
    .where(and(eq(employeeLeaveBalances.employeeId, employeeId), eq(employeeLeaveBalances.leaveType, balType)))
    .limit(1);
  if (!bal) return "Balance on record: N/A";
  const days = Number(bal.balanceDays ?? 0);
  const balanceName = leaveBalanceDisplayLabel(leaveType);
  if (leaveType === "EL" && Number(bal.setOffDays ?? 0) > 0) {
    return `${balanceName} balance: ${days} day(s) (+ set-off ${Number(bal.setOffDays)} day(s))`;
  }
  if (leaveType === "COMMUTED") {
    return `${balanceName} balance: ${days} day(s) (Commuted Leave debits at 2× calendar days)`;
  }
  return `${balanceName} balance: ${days} day(s)`;
}

/** Two-column Form-1 row matching specimen (no. + label | value). */
function form1Row(
  doc: PDFKit.PDFDocument,
  no: string,
  label: string,
  value: string,
  opts?: { labelWidth?: number; valueWidth?: number },
): void {
  const leftX = doc.page.margins.left;
  const labelW = opts?.labelWidth ?? 250;
  const gap = 8;
  const valueX = leftX + labelW + gap;
  const valueW = opts?.valueWidth ?? doc.page.width - doc.page.margins.right - valueX;
  const startY = doc.y;

  doc.font("Helvetica").fontSize(9);
  const labelText = `${no}.  ${label}`;
  const labelH = doc.heightOfString(labelText, { width: labelW });
  const valueH = doc.heightOfString(value || "—", { width: valueW });
  const rowH = Math.max(labelH, valueH, 14);

  doc.text(labelText, leftX, startY, { width: labelW, align: "left" });
  doc.text(value || "—", valueX, startY, { width: valueW, align: "left" });
  doc.y = startY + rowH + 6;
}

function form1FullWidth(
  doc: PDFKit.PDFDocument,
  text: string,
  opts?: { bold?: boolean; size?: number; gapAfter?: number },
): void {
  const leftX = doc.page.margins.left;
  const contentW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const startY = doc.y;
  doc.font(opts?.bold ? "Helvetica-Bold" : "Helvetica").fontSize(opts?.size ?? 9);
  const h = doc.heightOfString(text, { width: contentW });
  doc.text(text, leftX, startY, { width: contentW, align: "left" });
  doc.y = startY + h + (opts?.gapAfter ?? 6);
}

function drawBoardHeader(doc: PDFKit.PDFDocument): void {
  doc.fontSize(11).font("Helvetica-Bold").text("OFFICE OF THE GOA AGRICULTURAL PRODUCE &", { align: "center" });
  doc.text("LIVESTOCK MARKETING BOARD", { align: "center" });
  doc.moveDown(0.6);
}

function renderForm1(
  doc: PDFKit.PDFDocument,
  ctx: {
    leaveType: string;
    leaveTypeLabel: string;
    empName: string;
    designation: string;
    department: string;
    pay: string;
    fromDate: string;
    toDate: string;
    /** Calendar days of leave applied for (Item 6). Not HPL 2× debit / zero-debit types. */
    periodDays: number;
    debitDays: number;
    prefixDays: number;
    suffixDays: number;
    prefixFromDate: string | null;
    suffixToDate: string | null;
    reason: string;
    lastLeave: string;
    ltcProposed: boolean;
    ltcBlockYear: string;
    ltcLeaveEncashment: boolean;
    encashmentFromDate: string | null;
    encashmentToDate: string | null;
    encashmentDays: number | null;
    addressDuringLeave: string;
    leaveHq: string;
    substituteLabel: string;
    refundUndertakingI: string;
    refundUndertakingIi: string;
    controllingRemarks: string;
    controllingOfficerName: string;
    controllingOfficerDesignation: string;
    /** YYYY-MM-DD when DV verified; printed as DD/MM/YYYY under controlling officer signature. */
    verifyingOfficerDate: string;
    status: string;
    isExPostFacto: boolean;
    isRetrospective: boolean;
    revisedFromLeaveId: string | null;
    halfDay: string | null;
    applicationDate: string;
    enteredAt: string;
    verifiedAt: string;
    approvedAt: string;
  },
): void {
  drawBoardHeader(doc);

  doc.fontSize(12).font("Helvetica-Bold").text("FORM - 1", { align: "center" });
  doc.fontSize(8).font("Helvetica").text("(SEE RULE - 14)", { align: "center" });
  doc.moveDown(0.25);
  doc
    .fontSize(9)
    .font("Helvetica-Bold")
    .text("APPLICATION FOR LEAVE OR EXTENSION OF LEAVE PRESCRIBED", { align: "center" });
  doc
    .fontSize(8)
    .font("Helvetica")
    .text("UNDER CENTRAL CIVIL SERVICES (LEAVE) RULES, 1972", { align: "center" });
  doc.moveDown(0.35);
  doc.fontSize(9).font("Helvetica-Bold").text(`Leave type: ${ctx.leaveTypeLabel}`, { align: "center" });
  if (ctx.isExPostFacto) doc.fontSize(8).font("Helvetica").text("(Ex-post facto)", { align: "center" });
  if (ctx.revisedFromLeaveId) {
    doc.fontSize(8).font("Helvetica").text("(Revised application against previously sanctioned leave)", { align: "center" });
  }
  doc.moveDown(0.5);

  const ruleY = doc.y;
  doc
    .moveTo(doc.page.margins.left, ruleY)
    .lineTo(doc.page.width - doc.page.margins.right, ruleY)
    .strokeColor("#333333")
    .lineWidth(0.5)
    .stroke();
  doc.moveDown(0.5);

  const fromDisp = fmtDate(ctx.fromDate);
  const toDisp = fmtDate(ctx.toDate);

  form1Row(doc, "1", "Name of Applicant", ctx.empName);
  form1Row(doc, "2", "Post held", ctx.designation);
  form1Row(doc, "3", "Department, Office and Section", ctx.department);
  form1Row(doc, "4", "Pay", ctx.pay);
  form1Row(
    doc,
    "5",
    "House Rent and other compensatory Allowance drawn in the present post",
    "As applicable for the staff of Goa Agricultural Produce & Livestock Marketing Board",
  );

  const period =
    ctx.halfDay && ctx.fromDate === ctx.toDate
      ? `${ctx.leaveTypeLabel} — ${ctx.halfDay === "first_half" ? "first half" : ctx.halfDay === "second_half" ? "second half" : ctx.halfDay} on ${fromDisp} (${ctx.periodDays} day)`
      : `${ctx.leaveTypeLabel} for ${ctx.periodDays} day(s) from ${fromDisp} to ${toDisp}`;
  form1Row(doc, "6", "Nature and period of leave applied for", period);

  const holidayNote = " (being Saturday and Sunday and holiday)";
  let prefixSuffix = "Prefixed — Nil; Suffixed — Nil";
  if (ctx.prefixDays > 0 || ctx.suffixDays > 0) {
    const pre =
      ctx.prefixDays > 0
        ? `Prefixed — ${ctx.prefixDays} day(s)${ctx.prefixFromDate ? ` being from ${fmtDate(ctx.prefixFromDate)}` : ""}${holidayNote}`
        : "Prefixed — Nil";
    const suf =
      ctx.suffixDays > 0
        ? `Suffixed — ${ctx.suffixDays} day(s)${ctx.suffixToDate ? ` being up to ${fmtDate(ctx.suffixToDate)}` : ""}${holidayNote}`
        : "Suffixed — Nil";
    prefixSuffix = `${pre}; ${suf}`;
  }
  form1Row(doc, "7", "Sunday and holidays, if any, proposed to be prefixed / suffixed", prefixSuffix);
  form1Row(doc, "8", "Ground on which leave is applied for", ctx.reason || ctx.leaveTypeLabel);
  form1Row(doc, "9", "Date of return from last leave and the nature and period of that leave", ctx.lastLeave);

  const blockYear = blankOr(ctx.ltcBlockYear, "_______");
  let ltcText = ctx.ltcProposed
    ? `I propose to avail myself of leave travel concession for the block year ${blockYear} ensuing leave.`
    : `I do not propose to avail myself of leave travel concession for the block year ${blockYear} ensuing leave.`;
  if (ctx.ltcProposed && ctx.ltcLeaveEncashment) {
    const encFrom = ctx.encashmentFromDate ? fmtDate(ctx.encashmentFromDate) : "—";
    const encTo = ctx.encashmentToDate ? fmtDate(ctx.encashmentToDate) : "—";
    const encDays = ctx.encashmentDays ?? 10;
    ltcText += `\n10-A: Leave Encashment : Yes\n10-B: Leave Encashment : Earned Leave from ${encFrom} to ${encTo} (${encDays} day(s))`;
  }
  form1Row(doc, "10", "Leave Travel Concession", ltcText);
  form1Row(doc, "11", "Address during the leave period", ctx.addressDuringLeave || "—");
  if (ctx.leaveHq) form1Row(doc, "11A", "Leave headquarters / destination", ctx.leaveHq);
  if (ctx.substituteLabel) form1Row(doc, "11B", "Substitute arrangement", ctx.substituteLabel);

  // Item 12 — full-width left-aligned (same margin as items 1–11)
  form1FullWidth(
    doc,
    "12.  In the event of my resignation or Voluntary retirement from service I undertake to refund:",
    { size: 9, gapAfter: 8 },
  );
  form1Row(
    doc,
    "(i)",
    "The difference between the leave salary drawn during the commuted leave and that admissible during the half pay leave which would not have been admissible had sub-rule (1) of rule 30 not been applied",
    blankOr(ctx.refundUndertakingI, "Not Applicable"),
    { labelWidth: 320 },
  );
  form1Row(
    doc,
    "(ii)",
    "The leave salary during the leave which would not have been admissible had sub-rule (1) of rule 31 not been applied",
    blankOr(ctx.refundUndertakingIi, "Not Applicable"),
    { labelWidth: 320 },
  );
  form1FullWidth(doc, "(Score out whichever be not applicable)", { size: 8, gapAfter: 8 });

  if (ctx.leaveType === "ML") {
    form1FullWidth(doc, "• Maternity Leave — supporting medical / maternity documents enclosed when leave exceeds 3 days.", {
      size: 8,
    });
  } else if (ctx.leaveType === "PL") {
    form1FullWidth(doc, "• Paternity Leave — supporting documents enclosed when leave exceeds 3 days.", { size: 8 });
  } else if (ctx.leaveType === "COMMUTED") {
    form1FullWidth(
      doc,
      "• Commuted Leave — medical certificate / grounds enclosed when leave exceeds 3 days; Half Pay Leave debited at 2× days on approval.",
      { size: 8 },
    );
  } else if (ctx.leaveType === "CCL") {
    form1FullWidth(doc, "• Child Care Leave — subject to lifetime / annual caps as configured.", { size: 8 });
  } else if (ctx.leaveType === "EOL") {
    form1FullWidth(doc, "• Extraordinary Leave — debited from the EOL leave balance on sanction.", { size: 8 });
  }

  doc.moveDown(1.2);
  doc.font("Helvetica").fontSize(9).text("_______________________________", { align: "right" });
  doc.text("(SIGNATURE WITH DATE)", { align: "right" });
  doc.text(ctx.empName, { align: "right" });
  doc.text(formatLeaveStampLine(ctx.enteredAt, ctx.applicationDate), { align: "right" });

  doc.moveDown(1);
  const ruleY2 = doc.y;
  doc
    .moveTo(doc.page.margins.left, ruleY2)
    .lineTo(doc.page.width - doc.page.margins.right, ruleY2)
    .strokeColor("#333333")
    .lineWidth(0.5)
    .stroke();
  doc.moveDown(0.5);

  form1FullWidth(doc, "13.  Remarks and / or recommendations of Controlling Officer.", {
    bold: true,
    size: 9,
    gapAfter: 8,
  });
  form1FullWidth(
    doc,
    ctx.controllingRemarks || "_______________________________________________________________",
    { size: 9, gapAfter: 12 },
  );
  doc.font("Helvetica").fontSize(9).text("_______________________________", { align: "right" });
  doc.text("(SIGNATURE WITH DATE)", { align: "right" });
  if (ctx.controllingOfficerName) {
    doc.text(ctx.controllingOfficerName, { align: "right" });
  }
  if (ctx.controllingOfficerDesignation) {
    doc.text(ctx.controllingOfficerDesignation, { align: "right" });
  }
  if (ctx.verifiedAt || ctx.verifyingOfficerDate) {
    doc.text(formatLeaveStampLine(ctx.verifiedAt, ctx.verifyingOfficerDate), { align: "right" });
  }
  doc.moveDown(0.8);
  doc.font("Helvetica").fontSize(8).fillColor("#333333");
  doc.text(`Entered: ${stampDateAndTime(ctx.enteredAt, ctx.applicationDate)}`, { align: "left" });
  doc.text(`Verified: ${ctx.verifiedAt ? stampDateAndTime(ctx.verifiedAt) : "—"}`, { align: "left" });
  doc.text(`Approved: ${ctx.approvedAt ? stampDateAndTime(ctx.approvedAt) : "—"}`, { align: "left" });
  doc.fillColor("#000000");
}

function renderShortForm(
  doc: PDFKit.PDFDocument,
  ctx: {
    leaveType: string;
    leaveTypeLabel: string;
    empName: string;
    designation: string;
    department: string;
    fromDate: string;
    toDate: string;
    debitDays: number;
    reason: string;
    halfDay: string | null;
    dutyDateForSplH: string | null;
    balanceHint: string;
    addressDuringLeave: string;
    leaveHq: string;
    applicationDate: string;
    enteredAt: string;
    verifiedAt: string;
    approvedAt: string;
  },
): void {
  drawBoardHeader(doc);

  let title = `${ctx.leaveTypeLabel} application`;
  if (ctx.leaveType === "CL") title = "Casual Leave application";
  if (ctx.leaveType === "RH") title = "Restricted Holiday Leave application";
  if (ctx.leaveType === "SPL_H") title = "Special Holiday Leave application";

  const fromDisp = fmtDate(ctx.fromDate);
  const toDisp = fmtDate(ctx.toDate);
  const singleDay = ctx.fromDate === ctx.toDate;

  doc.fontSize(11).font("Helvetica-Bold").text(title, { align: "center" });
  doc.moveDown(0.8);

  doc.font("Helvetica").fontSize(10);
  doc.text("To,");
  doc.text("The Secretary,");
  doc.text("Goa Agricultural Produce & Livestock Marketing Board,");
  doc.text(`${GAPLMB_LEAVE_OFFICE_ADDRESS}.`);
  doc.moveDown(0.6);

  doc.font("Helvetica-Bold").text(
    `Subject: Application for ${ctx.leaveTypeLabel}${singleDay ? ` on ${fromDisp}` : ` from ${fromDisp} to ${toDisp}`}.`,
  );
  doc.moveDown(0.5);

  doc.font("Helvetica").text("Sir / Madam,");
  doc.moveDown(0.35);

  if (ctx.leaveType === "SPL_H" && ctx.dutyDateForSplH) {
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request that I may kindly be granted Special Holiday ${formatSanctionLeaveDatesPhrase(ctx.fromDate, ctx.toDate)} in lieu of duty attended on ${fmtDate(ctx.dutyDateForSplH)}.`,
      { align: "justify" },
    );
  } else if (ctx.leaveType === "RH") {
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request permission to avail Restricted Holiday on ${fromDisp}.`,
      { align: "justify" },
    );
  } else if (ctx.leaveType === "CL" && ctx.halfDay) {
    const half =
      ctx.halfDay === "first_half" ? "first half" : ctx.halfDay === "second_half" ? "second half" : ctx.halfDay;
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request Casual Leave for the ${half} on ${fromDisp} (${ctx.debitDays} day).`,
      { align: "justify" },
    );
  } else if (ctx.leaveType === "CL" && singleDay) {
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request Casual Leave for 1 day on ${fromDisp}.`,
      { align: "justify" },
    );
  } else if (singleDay) {
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request ${ctx.leaveTypeLabel} for 1 day on ${fromDisp}.`,
      { align: "justify" },
    );
  } else {
    doc.text(
      `I, ${ctx.empName}, ${ctx.designation}, request ${ctx.leaveTypeLabel} for ${ctx.debitDays} day(s) from ${fromDisp} to ${toDisp}.`,
      { align: "justify" },
    );
  }

  doc.moveDown(0.45);
  doc.text(`Reason / occasion: ${ctx.reason || "—"}`);
  doc.moveDown(0.25);
  doc.text(`Office / Section / Location: ${ctx.department}`);
  if (ctx.addressDuringLeave) {
    doc.moveDown(0.25);
    doc.text(`Address during leave: ${ctx.addressDuringLeave}`);
  }
  if (ctx.leaveHq) {
    doc.moveDown(0.25);
    doc.text(`Leave headquarters: ${ctx.leaveHq}`);
  }
  doc.moveDown(0.25);
  doc.text(ctx.balanceHint);
  doc.moveDown(0.8);
  doc.text("I shall be grateful if the above leave is sanctioned.");
  doc.moveDown(0.8);
  doc.text("Thanking you,");
  doc.moveDown(1.2);
  doc.text("Yours faithfully,");
  doc.moveDown(1.6);
  doc.text("_______________________________");
  doc.text(`(${ctx.empName})`);
  doc.text(ctx.designation);
  doc.moveDown(0.3);
  doc.fontSize(8).fillColor("#555555").text(formatLeaveStampLine(ctx.enteredAt, ctx.applicationDate), { align: "left" });
  doc.moveDown(0.4);
  doc.text(`Entered: ${stampDateAndTime(ctx.enteredAt, ctx.applicationDate)}`, { align: "left" });
  doc.text(`Verified: ${ctx.verifiedAt ? stampDateAndTime(ctx.verifiedAt) : "—"}`, { align: "left" });
  doc.text(`Approved: ${ctx.approvedAt ? stampDateAndTime(ctx.approvedAt) : "—"}`, { align: "left" });
  doc.fillColor("#000000");
}

export async function generateLeaveApplicationPdf(
  leaveRequestId: string,
): Promise<{ buffer: Buffer; leaveType: string; layout: "form1" | "short" }> {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveRequestId)).limit(1);
  if (!lr) throw new Error("Leave request not found");

  const [emp] = await db.select().from(employees).where(eq(employees.id, lr.employeeId)).limit(1);
  if (!emp) throw new Error("Employee not found");

  let substituteLabel = "";
  if (lr.substituteEmployeeId) {
    const [sub] = await db.select().from(employees).where(eq(employees.id, lr.substituteEmployeeId)).limit(1);
    if (sub) substituteLabel = `${empDisplayName(sub)} (${sub.empId ?? sub.id})`;
  }

  let controllingOfficerName = "";
  let controllingOfficerDesignation = "";
  if (lr.dvUser) {
    const [dv] = await db.select().from(users).where(eq(users.id, lr.dvUser)).limit(1);
    if (dv) {
      controllingOfficerName = dv.name;
      if (dv.employeeId) {
        const [dvEmp] = await db.select().from(employees).where(eq(employees.id, dv.employeeId)).limit(1);
        if (dvEmp) controllingOfficerDesignation = dvEmp.designation;
      }
    }
  }

  const leaveType = String(lr.leaveType).trim().toUpperCase();
  const leaveTypeLabel = leaveTypeDisplayName(leaveType);
  const empName = empDisplayName(emp);
  let primaryLocationName: string | null = null;
  let yardIsHo = false;
  if (emp.yardId) {
    const [yard] = await db.select().from(yards).where(eq(yards.id, emp.yardId)).limit(1);
    if (yard) {
      primaryLocationName = yard.name ?? yard.code ?? null;
      const t = String(yard.type ?? "").trim().toUpperCase();
      const n = String(yard.name ?? "").toLowerCase();
      yardIsHo = t === "HO" || n.includes("head office");
    }
  }
  const department = [
    "The Goa Agricultural Produce & Livestock Marketing Board",
    primaryLocationName ? primaryLocationName : null,
    yardIsHo && emp.section ? emp.section : null,
  ]
    .filter(Boolean)
    .join(", ");

  let balHint = await balanceHint(lr.employeeId, leaveType);
  // Applied for before or after its year: the balance on record is not the one this leave uses.
  const appliedYmd = String(lr.appliedAt ?? lr.createdAt ?? "").slice(0, 10);
  if (appliedYmd && isNextYearEntitlementLeave(leaveType, lr.fromDate, appliedYmd)) {
    balHint += ` (this leave counts against the ${lr.fromDate.slice(0, 4)} entitlement)`;
  } else if (isPastYearEntitlementLeave(leaveType, lr.fromDate, String(lr.createdAt ?? "").slice(0, 10))) {
    balHint += ` (this leave counts against the ${lr.fromDate.slice(0, 4)} balance)`;
  }
  const periodDays = inclusiveCalendarDays(lr.fromDate, lr.toDate);
  const debitDays =
    lr.debitDays != null
      ? Number(lr.debitDays)
      : leaveType === "COMMUTED"
        ? periodDays * 2
        : ["ML", "PL", "EOL"].includes(leaveType)
          ? 0
          : periodDays;

  const doc = new PDFDocument({ size: "A4", margin: 48 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const layout: "form1" | "short" = SHORT_FORM_TYPES.has(leaveType) ? "short" : "form1";
  let applicationDate =
    /^\d{4}-\d{2}-\d{2}/.test(String(lr.appliedAt ?? "").trim())
      ? String(lr.appliedAt).trim().slice(0, 10)
      : "";
  if (!applicationDate) {
    applicationDate = (await resolveLeaveApplicationDateFromAudit(leaveRequestId)) || "";
    if (applicationDate) {
      await db.update(leaveRequests).set({ appliedAt: applicationDate }).where(eq(leaveRequests.id, leaveRequestId));
    }
  }
  if (!applicationDate) applicationDate = lr.fromDate;

  const lastLeave = await lastLeaveSummary(lr.employeeId, lr.id, {
    applicationDate,
    revisedFromLeaveId: lr.revisedFromLeaveId ?? null,
    leaveType,
  });
  const verifyingOfficerDate = (await resolveLeaveVerifiedDateFromAudit(leaveRequestId)) || "";
  const enteredAt = await resolveLeaveEnteredAt(leaveRequestId, lr.createdAt);
  const verifiedAt = await resolveLeaveVerifiedAt(leaveRequestId, lr.verifiedAt);
  const approvedAt = await resolveLeaveApprovedAt(leaveRequestId, lr.approvedAt);

  if (layout === "short") {
    renderShortForm(doc, {
      leaveType,
      leaveTypeLabel,
      empName,
      designation: emp.designation,
      department,
      fromDate: lr.fromDate,
      toDate: lr.toDate,
      debitDays,
      reason: lr.reason ?? "",
      halfDay: lr.halfDay ?? null,
      dutyDateForSplH: lr.dutyDateForSplH ?? null,
      balanceHint: balHint,
      addressDuringLeave: lr.addressDuringLeave ?? "",
      leaveHq: lr.leaveHq ?? "",
      applicationDate,
      enteredAt,
      verifiedAt,
      approvedAt,
    });
  } else {
    renderForm1(doc, {
      leaveType,
      leaveTypeLabel,
      empName,
      designation: emp.designation,
      department,
      pay: payLine(emp),
      fromDate: lr.fromDate,
      toDate: lr.toDate,
      periodDays,
      debitDays,
      prefixDays: Number(lr.prefixDays ?? 0),
      suffixDays: Number(lr.suffixDays ?? 0),
      prefixFromDate: lr.prefixFromDate ?? null,
      suffixToDate: lr.suffixToDate ?? null,
      reason: lr.reason ?? "",
      lastLeave,
      ltcProposed: lr.ltcProposed === true,
      ltcBlockYear: lr.ltcBlockYear ?? "",
      ltcLeaveEncashment: lr.ltcLeaveEncashment === true,
      encashmentFromDate: lr.encashmentFromDate ?? null,
      encashmentToDate: lr.encashmentToDate ?? null,
      encashmentDays: lr.encashmentDays ?? null,
      addressDuringLeave: lr.addressDuringLeave ?? "",
      leaveHq: lr.leaveHq ?? "",
      substituteLabel,
      refundUndertakingI: lr.refundUndertakingI ?? "",
      refundUndertakingIi: lr.refundUndertakingIi ?? "",
      controllingRemarks: lr.controllingOfficerRemarks ?? "",
      controllingOfficerName,
      controllingOfficerDesignation,
      verifyingOfficerDate,
      status: lr.status,
      isExPostFacto: lr.isExPostFacto === true,
      isRetrospective: lr.isRetrospective === true,
      revisedFromLeaveId: lr.revisedFromLeaveId ?? null,
      halfDay: lr.halfDay ?? null,
      applicationDate,
      enteredAt,
      verifiedAt,
      approvedAt,
    });
  }

  doc.end();
  await new Promise<void>((resolve) => doc.on("end", resolve));
  return { buffer: Buffer.concat(chunks), leaveType, layout };
}
