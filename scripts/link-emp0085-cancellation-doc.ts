import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "../server/db";
import { employeeDocuments, leaveRequests } from "@shared/db-schema";
import { assertSafeUploadRelativeKey, getUploadBlobStore } from "../server/object-storage";
import {
  isAllowedEmployeeDocumentFileName,
  writeEmployeeDocumentBuffer,
} from "../server/employee-document-storage";

const LEAVE_ID = "xCdVFN0M5Z2WeWa2bR20U";

async function main() {
  const [lr] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, LEAVE_ID)).limit(1);
  if (!lr) throw new Error("leave not found");
  const store = getUploadBlobStore();
  const blobKey = assertSafeUploadRelativeKey(`leaves/cancellation-orders/${LEAVE_ID}.pdf`);
  const buffer = await store.get(blobKey);
  if (!buffer?.length) throw new Error("cancellation PDF blob missing");

  const orderNo = String(lr.cancellationOrderNo ?? "").trim() || "GAPLMB/396/ADM-2026/275";
  const stored = `lcn-${LEAVE_ID}.pdf`;
  if (!isAllowedEmployeeDocumentFileName(stored)) throw new Error(`stored name not allowed: ${stored}`);

  const empBlobKey = `employees/${lr.employeeId}/${stored}`;
  const displayName = `Leave Cancellation Order (${orderNo}).pdf`;
  const ts = new Date().toISOString();
  await writeEmployeeDocumentBuffer(lr.employeeId, stored, buffer);

  const [existing] = await db
    .select()
    .from(employeeDocuments)
    .where(and(eq(employeeDocuments.employeeId, lr.employeeId), eq(employeeDocuments.blobKey, empBlobKey)))
    .limit(1);

  if (existing) {
    await db
      .update(employeeDocuments)
      .set({
        docType: "Leave Cancellation Order",
        fileName: displayName,
        mimeType: "application/pdf",
        sizeBytes: buffer.length,
        status: "Approved",
      })
      .where(eq(employeeDocuments.id, existing.id));
    console.log({ action: "updated", id: existing.id, orderNo, bytes: buffer.length });
  } else {
    const id = nanoid();
    await db.insert(employeeDocuments).values({
      id,
      employeeId: lr.employeeId,
      docType: "Leave Cancellation Order",
      fileName: displayName,
      mimeType: "application/pdf",
      sizeBytes: buffer.length,
      blobKey: empBlobKey,
      status: "Approved",
      uploadedBy: null,
      createdAt: ts,
    });
    console.log({ action: "inserted", id, orderNo, bytes: buffer.length });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
