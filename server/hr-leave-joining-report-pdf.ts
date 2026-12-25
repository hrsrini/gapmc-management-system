import PDFDocument from "pdfkit";
import { db } from "./db";
import { employees, leaveRequests, users, yards } from "@shared/db-schema";
import { eq } from "drizzle-orm";
import {
  employeeHonorific,
  formatLeaveOrderDateDisplay,
  formatLeaveStampIst,
  GAPLMB_LEAVE_OFFICE_ADDRESS,
  leaveTypeDisplayName,
} from "@shared/hr-leave-display";

function stampLine(iso: string | null | undefined): { date: string; time: string } {
  const stamp = formatLeaveStampIst(iso);
  return stamp ?? { date: "—", time: "—" };
}

/**
 * Pre-filled Joining Report PDF. Acknowledgement by the Controlling Officer
 * is printed when joiningReportAckAt is recorded.
 */
export async function generateJoiningReportPdf(leaveRequestId: string): Promise<{ buffer: Buffer; rejoiningDate: string }> {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveRequestId)).limit(1);
  if (!lr) throw new Error("Leave request not found");
  if (lr.status !== "Approved") throw new Error("Joining Report is only for approved leave");

  const rejoiningDate = lr.rejoiningDate?.trim() || "";
  if (!rejoiningDate) throw new Error("Rejoining date must be entered before generating Joining Report");

  const [emp] = await db.select().from(employees).where(eq(employees.id, lr.employeeId)).limit(1);
  if (!emp) throw new Error("Employee not found");

  const empName = `${emp.firstName} ${emp.middleName ?? ""} ${emp.surname}`.replace(/\s+/g, " ").trim();
  const leaveTypeLabel = leaveTypeDisplayName(lr.leaveType);
  const rejoiningDisp = formatLeaveOrderDateDisplay(rejoiningDate) || rejoiningDate;
  const fromDisp = formatLeaveOrderDateDisplay(lr.fromDate) || lr.fromDate;
  const toDisp = formatLeaveOrderDateDisplay(lr.toDate) || lr.toDate;
  const orderDateDisp = formatLeaveOrderDateDisplay(lr.orderDate) || "—";

  let primaryLocationName = String(emp.locationPosted ?? "").trim();
  let yardIsHo = false;
  if (emp.yardId) {
    const [yard] = await db.select().from(yards).where(eq(yards.id, emp.yardId)).limit(1);
    if (yard) {
      primaryLocationName = String(yard.name ?? yard.code ?? primaryLocationName).trim();
      const t = String(yard.type ?? "").trim().toUpperCase();
      const n = String(yard.name ?? "").toLowerCase();
      yardIsHo = t === "HO" || n.includes("head office");
    }
  }
  const section = String(emp.section ?? "").trim();
  const locationSection =
    [primaryLocationName || null, yardIsHo && section ? section : null].filter(Boolean).join(", ") || "—";

  let ackName = "";
  let ackDesignation = "";
  let officerAcknowledged = false;
  if (lr.joiningReportAckBy) {
    const [ackUser] = await db.select().from(users).where(eq(users.id, lr.joiningReportAckBy)).limit(1);
    const ackEmployeeId = String(ackUser?.employeeId ?? "").trim();
    if (ackUser && ackEmployeeId && ackEmployeeId !== lr.employeeId) {
      officerAcknowledged = true;
      ackName = ackUser.name;
      const [ackEmp] = await db.select().from(employees).where(eq(employees.id, ackEmployeeId)).limit(1);
      if (ackEmp) ackDesignation = ackEmp.designation;
    }
  }

  const employeeStamp = stampLine(lr.rejoiningReportedAt);
  const ackStamp = stampLine(officerAcknowledged ? lr.joiningReportAckAt : null);

  const doc = new PDFDocument({ size: "A4", margin: 60 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  doc.fontSize(14).font("Helvetica-Bold").text("OFFICE OF THE GOA AGRICULTURAL PRODUCE &", { align: "center" });
  doc.text("LIVESTOCK MARKETING BOARD", { align: "center" });
  doc.moveDown(0.3);
  doc.fontSize(10).font("Helvetica").text(GAPLMB_LEAVE_OFFICE_ADDRESS, { align: "center" });
  doc.moveDown(1);

  doc.fontSize(12).font("Helvetica-Bold").text("JOINING REPORT", { align: "center" });
  doc.moveDown(1);

  doc.fontSize(10).font("Helvetica");
  if (lr.fileNo) {
    doc.text(`Reference Sanction Order No.: ${lr.fileNo} dated ${orderDateDisp}`);
    doc.moveDown(0.5);
  }

  doc.text(
    `I, ${employeeHonorific(emp.gender, emp.maritalStatus)} ${empName}, ${emp.designation}, hereby report that I have resumed duty on ${rejoiningDisp} after availing ${leaveTypeLabel} from ${fromDisp} to ${toDisp}.`,
  );
  doc.moveDown(0.8);

  doc.text(`Employee ID: ${emp.empId ?? emp.id}`);
  doc.text(`Location / Section: ${locationSection}`);
  if (lr.leaveHq) doc.text(`Leave Headquarters (as sanctioned): ${lr.leaveHq}`);
  doc.moveDown(1);

  doc.text(
    "I confirm that I have reported for duty on the date stated above. This report is generated from the Leave Management System for signature and offline / hard-copy submission.",
  );
  doc.moveDown(2);

  doc.text("_______________________________", { align: "left" });
  doc.text("Signature of Employee", { align: "left" });
  doc.text(`Name: ${empName}`);
  doc.text(`Date: ${employeeStamp.date}    Time: ${employeeStamp.time}`);
  doc.moveDown(2);

  doc.text("_______________________________", { align: "left" });
  doc.text("Acknowledged by Controlling Officer", { align: "left" });
  doc.text(`Name: ${ackName || "_______________"}`);
  doc.text(`Designation: ${ackDesignation || "_______________"}`);
  doc.text(`Date: ${officerAcknowledged ? ackStamp.date : "_______________"}    Time: ${officerAcknowledged ? ackStamp.time : "_______________"}`);

  doc.end();
  await new Promise<void>((resolve) => doc.on("end", resolve));
  return { buffer: Buffer.concat(chunks), rejoiningDate };
}
