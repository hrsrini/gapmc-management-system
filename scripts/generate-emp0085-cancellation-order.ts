/**
 * One-off: issue cancellation order PDF for EMP-0085 cancelled CL leave.
 * Run: npx dotenv -e .env -- tsx scripts/generate-emp0085-cancellation-order.ts
 */
import { and, eq } from "drizzle-orm";
import { db } from "../server/db";
import { employeeLeaveBalances, employees, leaveRequests, serviceBookEntries } from "@shared/db-schema";
import { generateLeaveCancellationOrderPdf } from "../server/hr-leave-cancellation-order-pdf";
import { assertSafeUploadRelativeKey, getUploadBlobStore } from "../server/object-storage";
import { nanoid } from "nanoid";

const LEAVE_ID = "xCdVFN0M5Z2WeWa2bR20U";
const DEFAULT_REASON =
  "Erroneously applied and approved; leave not availed. Cancellation of Order No. GAPLMB/396/ADM-2026/269.";

async function main() {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, LEAVE_ID)).limit(1);
  if (!lr) {
    console.error("Leave not found:", LEAVE_ID);
    process.exit(1);
  }
  const [emp] = await db.select().from(employees).where(eq(employees.id, lr.employeeId)).limit(1);
  console.log({
    empId: emp?.empId,
    status: lr.status,
    fileNo: lr.fileNo,
    leaveType: lr.leaveType,
    fromDate: lr.fromDate,
    cancelReason: lr.cancelReason,
    cancellationOrderNo: lr.cancellationOrderNo,
  });

  const [bal] = await db
    .select()
    .from(employeeLeaveBalances)
    .where(and(eq(employeeLeaveBalances.employeeId, lr.employeeId), eq(employeeLeaveBalances.leaveType, "CL")))
    .limit(1);
  console.log({ clBalanceDays: bal?.balanceDays });

  if (lr.status !== "Cancelled") {
    console.error("Leave is not Cancelled; aborting.");
    process.exit(1);
  }

  const reason = lr.cancelReason?.trim() || DEFAULT_REASON;
  if (!lr.cancelReason?.trim()) {
    await db.update(leaveRequests).set({ cancelReason: reason }).where(eq(leaveRequests.id, LEAVE_ID));
  }

  const { buffer, orderNo, orderDate } = await generateLeaveCancellationOrderPdf(LEAVE_ID);
  const store = getUploadBlobStore();
  const blobKey = assertSafeUploadRelativeKey(`leaves/cancellation-orders/${LEAVE_ID}.pdf`);
  await store.put(blobKey, buffer, "application/pdf");
  await db
    .update(leaveRequests)
    .set({
      cancelReason: reason,
      cancellationOrderNo: orderNo,
      cancellationOrderDate: orderDate,
      cancellationOrderPdfUrl: `/api/hr/leaves/${LEAVE_ID}/cancellation-order`,
    })
    .where(eq(leaveRequests.id, LEAVE_ID));

  const ts = new Date().toISOString();
  await db.insert(serviceBookEntries).values({
    id: nanoid(),
    employeeId: lr.employeeId,
    section: "History",
    content: {
      type: "leave_cancellation",
      leaveRequestId: LEAVE_ID,
      leaveType: lr.leaveType,
      leaveTypeLabel: "Casual Leave",
      fromDate: lr.fromDate,
      toDate: lr.toDate,
      debitDays: lr.debitDays ?? null,
      fileNo: lr.fileNo ?? null,
      cancellationOrderNo: orderNo,
      cancelReason: reason,
      text: `Casual Leave leave cancelled for ${lr.fromDate} to ${lr.toDate} (Sanction Order No: ${lr.fileNo ?? "—"}). Cancellation Order No: ${orderNo}. Reason: ${reason}. Leave balance restored.`,
    },
    isImmutable: true,
    status: "Approved",
    doUser: lr.doUser ?? null,
    dvUser: lr.dvUser ?? null,
    approvedBy: null,
    approvedAt: ts,
    rejectionReasonCode: null,
    rejectionRemarks: null,
    workflowRevisionCount: 0,
    dvReturnRemarks: null,
  });

  console.log({ orderNo, orderDate, bytes: buffer.length, pdfUrl: `/api/hr/leaves/${LEAVE_ID}/cancellation-order` });
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
