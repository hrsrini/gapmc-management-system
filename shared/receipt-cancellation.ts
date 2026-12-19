/** IRCAR — inadvertent receipt cancellation and accounting reversal. */

export const CANCELLATION_REQUEST_STATUSES = [
  "Draft",
  "PendingVerification",
  "Returned",
  "VerifiedPendingApproval",
  "ApprovedCancelled",
  "Rejected",
  "Withdrawn",
] as const;

export type CancellationRequestStatus = (typeof CANCELLATION_REQUEST_STATUSES)[number];

export const OPEN_CANCELLATION_STATUSES: CancellationRequestStatus[] = [
  "Draft",
  "PendingVerification",
  "Returned",
  "VerifiedPendingApproval",
];

export const CANCELLATION_REASON_CATEGORIES = [
  "Wrong party",
  "Wrong head",
  "Wrong amount",
  "Duplicate entry",
  "Test entry",
  "Other",
] as const;

export const CANCELLATION_CASE_TYPES = ["A", "B"] as const;
export type CancellationCaseType = (typeof CANCELLATION_CASE_TYPES)[number];

export const CANCELLATION_DOCUMENT_TYPES = [
  "ReceiptCopy",
  "EmployeeEmail",
  "SignedApplication",
  "BankStatementExtract",
  "CancellationRecord",
] as const;

export type CancellationDocumentType = (typeof CANCELLATION_DOCUMENT_TYPES)[number];

export const RECEIPT_CANCELLATION_AGE_LIMIT_DAYS = 180;

export function cancellationRequestStatusLabel(status: string): string {
  switch (status) {
    case "Draft":
      return "Draft";
    case "PendingVerification":
      return "Pending Verification";
    case "Returned":
      return "Returned";
    case "VerifiedPendingApproval":
      return "Pending Approval";
    case "ApprovedCancelled":
      return "Cancelled – Null and Void";
    case "Rejected":
      return "Rejected";
    case "Withdrawn":
      return "Withdrawn";
    default:
      return status;
  }
}

export function receiptCancellationDisplayStatus(
  receiptStatus: string | null | undefined,
  cancellationStatus: string | null | undefined,
): string {
  const cancel = String(cancellationStatus ?? "").trim();
  if (cancel === "Cancelled" || String(receiptStatus ?? "") === "Cancelled") {
    return "Cancelled – Null and Void";
  }
  if (cancel === "CancellationInProgress") return "Cancellation in progress";
  return String(receiptStatus ?? "");
}

export function isReceiptCancelled(
  receiptStatus: string | null | undefined,
  cancellationStatus?: string | null,
): boolean {
  return (
    String(cancellationStatus ?? "").trim() === "Cancelled" ||
    String(receiptStatus ?? "").trim() === "Cancelled"
  );
}

export function isReceiptLockedForCancellation(cancellationStatus: string | null | undefined): boolean {
  const s = String(cancellationStatus ?? "").trim();
  return s === "CancellationInProgress" || s === "Cancelled";
}
