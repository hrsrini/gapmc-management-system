import { and, eq } from "drizzle-orm";
import { db } from "../server/db";
import { employeeLeaveBalances, employees, leaveRequests } from "@shared/db-schema";
import { getUploadBlobStore, assertSafeUploadRelativeKey } from "../server/object-storage";
import { canTransitionLeaveRequest } from "../server/workflow";

async function main() {
  const [emp] = await db.select().from(employees).where(eq(employees.empId, "EMP-0085")).limit(1);
  if (!emp) {
    console.error("EMP-0085 not found");
    process.exit(1);
  }

  const leaves = await db.select().from(leaveRequests).where(eq(leaveRequests.employeeId, emp.id));
  const target =
    leaves.find((l) => l.id === "xCdVFN0M5Z2WeWa2bR20U") ||
    leaves.find((l) => String(l.fileNo ?? "").includes("396")) ||
    leaves.find((l) => l.fromDate === "2026-12-17" && l.leaveType === "CL");

  const [bal] = await db
    .select()
    .from(employeeLeaveBalances)
    .where(and(eq(employeeLeaveBalances.employeeId, emp.id), eq(employeeLeaveBalances.leaveType, "CL")))
    .limit(1);

  console.log("--- EMP-0085 state ---");
  console.log({
    employeeId: emp.id,
    empId: emp.empId,
    clBalanceDays: bal?.balanceDays ?? null,
    clSetOffDays: bal?.setOffDays ?? null,
  });

  if (!target) {
    console.error("Target leave not found");
    console.log(
      "All leaves:",
      leaves.map((l) => ({ id: l.id, status: l.status, type: l.leaveType, from: l.fromDate, fileNo: l.fileNo })),
    );
    process.exit(1);
  }

  console.log("--- Leave row ---");
  console.log({
    id: target.id,
    status: target.status,
    leaveType: target.leaveType,
    fromDate: target.fromDate,
    toDate: target.toDate,
    debitDays: target.debitDays,
    debitFromSetOffDays: target.debitFromSetOffDays,
    debitFromBalanceDays: target.debitFromBalanceDays,
    fileNo: target.fileNo,
    cancelReason: target.cancelReason,
    cancellationOrderNo: target.cancellationOrderNo,
    cancellationOrderDate: target.cancellationOrderDate,
    cancellationOrderPdfUrl: target.cancellationOrderPdfUrl,
    cancelledAt: target.cancelledAt,
  });

  const issues: string[] = [];
  if (target.status !== "Cancelled") issues.push(`status is ${target.status}, expected Cancelled`);
  if (Number(bal?.balanceDays ?? 0) < 1) issues.push(`CL balance ${bal?.balanceDays} expected >= 1`);
  if (!target.cancelReason?.trim()) issues.push("cancelReason missing");
  if (!target.cancellationOrderNo?.trim()) issues.push("cancellationOrderNo missing");
  if (!target.cancellationOrderPdfUrl?.trim()) issues.push("cancellationOrderPdfUrl missing");

  const store = getUploadBlobStore();
  const blobKey = assertSafeUploadRelativeKey(`leaves/cancellation-orders/${target.id}.pdf`);
  const buf = await store.get(blobKey);
  console.log("--- Cancellation PDF blob ---");
  console.log({ blobKey, present: Boolean(buf), bytes: buf?.length ?? 0 });
  if (!buf || buf.length < 100) issues.push("cancellation order PDF blob missing/empty");

  // Workflow sanity
  const fakeDa = { id: "u", roles: [{ tier: "DA" }] } as any;
  const fakeDo = { id: "u", roles: [{ tier: "DO" }] } as any;
  const daCanCancelApproved = canTransitionLeaveRequest(fakeDa, "Approved", "Cancelled");
  const doCanCancelApproved = canTransitionLeaveRequest(fakeDo, "Approved", "Cancelled");
  console.log("--- Workflow ---");
  console.log({ daCanCancelApproved, doCanCancelApproved });
  if (!daCanCancelApproved.allowed) issues.push("DA cannot cancel Approved");
  if (doCanCancelApproved.allowed) issues.push("DO should not cancel Approved");

  console.log("--- Result ---");
  if (issues.length) {
    console.log({ ok: false, issues });
    process.exit(1);
  }
  console.log({ ok: true });
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
