import { createHash } from "crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  accountingReversals,
  employees,
  iomsReceipts,
  marketTransactions,
  premisesSdLedgerEntries,
  receiptCancellationDocuments,
  receiptCancellationLog,
  receiptCancellationRequests,
  receiptCancellationSequence,
  receiptDeposits,
  rentDepositLedger,
  rentInvoices,
  traderLicences,
  users,
  yards,
} from "@shared/db-schema";
import {
  CANCELLATION_REASON_CATEGORIES,
  OPEN_CANCELLATION_STATUSES,
  RECEIPT_CANCELLATION_AGE_LIMIT_DAYS,
  isReceiptCancelled,
  type CancellationCaseType,
} from "@shared/receipt-cancellation";
import { daysSinceIssueYmd } from "@shared/receipt-deposit";
import { financialYearLabel } from "@shared/premises-security-deposit";
import { isM05ConsolidatedReceipt, parseM05ConsolidatedBreakdown } from "@shared/manual-consolidated-receipt";
import { db } from "./db";
import { resolveReceiptGeneratedAt } from "./receipt-generated-at";
import { attachReceiptLicenceNos } from "./ioms-receipt-licence-display";
import { getUploadBlobStore } from "./object-storage";
import { buildIomsReceiptPdf } from "./receipt-pdf";
import {
  m03InvoiceIdsCoveredByReceipt,
  revertM03InvoicePaidAfterReceiptUnsettled,
} from "./receipt-deposit-service";
import { latestRentDepositLedgerRowForInvoice, rentInvoiceLedgerScope } from "./rent-ledger-scope";
import { buildCancellationRecordPdf } from "./receipt-cancellation-record-pdf";
import { sendSmtpMail } from "./smtp-config";
import { storage } from "./storage";

export type IrcarActorRole = "clerk" | "accountant" | "officer" | "audit" | "viewer" | "none";

export type IrcarActor = {
  userId: string;
  employeeId: string;
  loginId: string;
  name: string;
  designation: string;
  section: string | null;
  yardId: string;
  yardType: string | null;
  isAdmin: boolean;
  role: IrcarActorRole;
  canView: boolean;
  canInitiate: boolean;
  canVerify: boolean;
  canApprove: boolean;
};

export type EligibilityCheck = {
  key: string;
  label: string;
  passed: boolean;
  message: string;
};

type ReceiptRow = typeof iomsReceipts.$inferSelect;
type RequestRow = typeof receiptCancellationRequests.$inferSelect;

const MAX_DOC_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOC_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

function nowIso(): string {
  return new Date().toISOString();
}

function employeeName(row: { firstName: string; middleName: string | null; surname: string }): string {
  return [row.firstName, row.middleName, row.surname].map((p) => String(p ?? "").trim()).filter(Boolean).join(" ");
}

function norm(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export async function loadIrcarActor(user: {
  id: string;
  email: string;
  name: string;
  employeeId: string;
  isAdmin: boolean;
}): Promise<IrcarActor> {
  const [emp] = await db.select().from(employees).where(eq(employees.id, user.employeeId)).limit(1);
  const [yard] = emp
    ? await db.select({ type: yards.type, name: yards.name }).from(yards).where(eq(yards.id, emp.yardId)).limit(1)
    : [];
  const designation = String(emp?.designation ?? "").trim();
  const section = emp?.section ? String(emp.section).trim() : null;
  const yardType = yard?.type ? String(yard.type) : null;
  const hoAccounts = yardType === "HO" && norm(section) === "accounts section";
  const des = norm(designation);
  let role: IrcarActorRole = "none";
  if (hoAccounts && (des === "account clerk" || des === "accounts clerk")) role = "clerk";
  else if (hoAccounts && des === "accountant") role = "accountant";
  else if (hoAccounts && (des === "account officer" || des === "accounts officer")) role = "officer";
  else if (norm(section) === "inspection section" || user.isAdmin) role = user.isAdmin ? "viewer" : "audit";
  else if (hoAccounts) role = "audit";

  const canView = user.isAdmin || role !== "none";
  return {
    userId: user.id,
    employeeId: user.employeeId,
    loginId: user.email,
    name: emp ? employeeName(emp) : user.name,
    designation: designation || (user.isAdmin ? "System Administrator" : "—"),
    section,
    yardId: emp?.yardId ?? "",
    yardType,
    isAdmin: user.isAdmin,
    role,
    canView,
    canInitiate: role === "clerk",
    canVerify: role === "accountant",
    canApprove: role === "officer",
  };
}

async function nextNumber(series: "CNR" | "CAN" | "REV"): Promise<string> {
  const fy = financialYearLabel(new Date());
  const rows = await db
    .insert(receiptCancellationSequence)
    .values({ series, financialYear: fy, lastSeq: 1 })
    .onConflictDoUpdate({
      target: [receiptCancellationSequence.series, receiptCancellationSequence.financialYear],
      set: { lastSeq: sql`${receiptCancellationSequence.lastSeq} + 1` },
    })
    .returning({ lastSeq: receiptCancellationSequence.lastSeq });
  const seq = rows[0]?.lastSeq ?? 1;
  return `${series}/${fy}/${String(seq).padStart(4, "0")}`;
}

export async function writeCancellationLog(args: {
  requestId?: string | null;
  receiptId?: string | null;
  requestNo?: string | null;
  action: string;
  oldStatus?: string | null;
  newStatus?: string | null;
  actor?: Pick<IrcarActor, "userId" | "loginId" | "designation"> | null;
  remark?: string | null;
  ip?: string | null;
}): Promise<void> {
  await db.insert(receiptCancellationLog).values({
    id: nanoid(),
    requestId: args.requestId ?? null,
    receiptId: args.receiptId ?? null,
    requestNo: args.requestNo ?? null,
    action: args.action,
    oldStatus: args.oldStatus ?? null,
    newStatus: args.newStatus ?? null,
    userId: args.actor?.userId ?? null,
    loginId: args.actor?.loginId ?? "public",
    designation: args.actor?.designation ?? null,
    remark: args.remark ?? null,
    ip: args.ip ?? null,
    createdAt: nowIso(),
  });
}

function receiptDateYmd(receipt: ReceiptRow): string {
  return String(receipt.createdAt ?? "").slice(0, 10);
}

function isOnlineMode(mode: string | null | undefined): boolean {
  return String(mode ?? "").trim() === "Online";
}

function isChequeMode(mode: string | null | undefined): boolean {
  const m = String(mode ?? "").trim();
  return m === "Cheque" || m === "DD";
}

function adjustedAgainstAdvance(receipt: ReceiptRow): boolean {
  if (String(receipt.paymentMode ?? "") === "Adjustment") return true;
  const narration = String(receipt.narration ?? "");
  if (/adjusted against/i.test(narration)) return true;
  const raw = String(receipt.m03BreakdownJson ?? "");
  return /"advance|adjusted/i.test(raw) && /advance/i.test(raw);
}

async function depositPosition(receipt: ReceiptRow): Promise<{
  blocked: boolean;
  final: boolean;
  depositRef: string | null;
  status: string | null;
  employeeName: string | null;
  date: string | null;
  message: string | null;
}> {
  let deposit = null as typeof receiptDeposits.$inferSelect | null;
  if (receipt.depositId) {
    const [row] = await db.select().from(receiptDeposits).where(eq(receiptDeposits.id, receipt.depositId)).limit(1);
    deposit = row ?? null;
  }
  const receiptDeposit = String(receipt.depositStatus ?? "").trim();
  const status = deposit?.status ?? receiptDeposit ?? null;
  const openDeposit =
    status === "DepositedPendingVerification" ||
    status === "VerifiedPendingApproval" ||
    status === "DepositVerified" ||
    receiptDeposit === "DepositedPendingVerification" ||
    receiptDeposit === "DepositVerified";
  const settled =
    status === "ApprovedSettled" ||
    receiptDeposit === "DepositSettled" ||
    (receiptDeposit === "AutoSettled" && !isOnlineMode(receipt.paymentMode));

  if (!openDeposit && !settled) {
    return { blocked: false, final: false, depositRef: null, status: null, employeeName: null, date: null, message: null };
  }

  let employeeLabel = "the depositing employee";
  const actorId = deposit?.createdBy ?? null;
  if (actorId) {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1);
    if (u?.name) employeeLabel = u.name;
  }
  const date = String(deposit?.depositDate ?? deposit?.createdAt ?? "").slice(0, 10) || "the deposit date";
  const ref = deposit?.depositRefNo ?? receipt.depositId ?? "—";
  const shownStatus = status === "DepositVerified" ? "VerifiedPendingApproval" : status === "DepositSettled" ? "ApprovedSettled" : status;
  const message = `This receipt amount has been marked as deposited by ${employeeLabel} on ${date} in deposit ${ref} (status: ${shownStatus}). Please confirm with the depositing employee. Hence this receipt cannot be cancelled.`;
  return {
    blocked: true,
    final: settled,
    depositRef: ref,
    status: shownStatus,
    employeeName: employeeLabel,
    date,
    message,
  };
}

export async function evaluateReceiptCancellationEligibility(args: {
  receiptNo?: string;
  receiptId?: string;
  excludeRequestId?: string;
  actor?: IrcarActor;
  ip?: string | null;
  log?: boolean;
}): Promise<{
  receipt: ReceiptRow | null;
  checks: EligibilityCheck[];
  eligible: boolean;
  blockMessage: string | null;
  details: Record<string, unknown> | null;
  existingRequestId: string | null;
}> {
  const checks: EligibilityCheck[] = [];
  const receiptNo = String(args.receiptNo ?? "").trim();
  const [receipt] = args.receiptId
    ? await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, args.receiptId)).limit(1)
    : receiptNo
      ? await db.select().from(iomsReceipts).where(eq(iomsReceipts.receiptNo, receiptNo)).limit(1)
      : [];

  checks.push({
    key: "exists",
    label: "Receipt exists",
    passed: Boolean(receipt),
    message: receipt ? "Receipt found." : "No receipt matches that number.",
  });
  if (!receipt) {
    return { receipt: null, checks, eligible: false, blockMessage: checks[0].message, details: null, existingRequestId: null };
  }

  const cancelled = isReceiptCancelled(receipt.status, receipt.cancellationStatus);
  checks.push({
    key: "notCancelled",
    label: "Receipt is not already cancelled",
    passed: !cancelled,
    message: cancelled ? "This receipt is already Cancelled – Null and Void." : "Receipt is not cancelled.",
  });

  const deposit = await depositPosition(receipt);
  checks.push({
    key: "deposit",
    label: "Receipt is not part of a deposit",
    passed: !deposit.blocked,
    message: deposit.blocked
      ? deposit.message!
      : "Receipt is undeposited, or its deposit was reversed or rejected.",
  });

  const accounted =
    deposit.final ||
    String(receipt.depositStatus ?? "") === "DepositSettled" ||
    adjustedAgainstAdvance(receipt);
  const paidLike = receipt.status === "Paid" || receipt.status === "Reconciled";
  checks.push({
    key: "notAccounted",
    label: "Receipt is not settled or adjusted against an advance ledger",
    passed: paidLike && !accounted,
    message: !paidLike
      ? `Receipt status is ${receipt.status}. Only a generated receipt can be cancelled.`
      : accounted
        ? deposit.final
          ? "This receipt is ApprovedSettled and cannot be cancelled."
          : "This receipt has been adjusted against an advance ledger and cannot be cancelled."
        : "Receipt is not ApprovedSettled and is not adjusted against an advance ledger.",
  });

  const open = await db
    .select({
      id: receiptCancellationRequests.id,
      requestNo: receiptCancellationRequests.requestNo,
      status: receiptCancellationRequests.status,
      createdBy: receiptCancellationRequests.createdBy,
    })
    .from(receiptCancellationRequests)
    .where(
      and(
        eq(receiptCancellationRequests.receiptId, receipt.id),
        inArray(receiptCancellationRequests.status, OPEN_CANCELLATION_STATUSES),
      ),
    );
  const otherOpen = open.filter((r) => {
    if (r.id === args.excludeRequestId) return false;
    if (args.actor && r.createdBy === args.actor.userId && (r.status === "Draft" || r.status === "Returned")) {
      return false;
    }
    return true;
  });
  const ownDraft = open.find(
    (r) => args.actor && r.createdBy === args.actor.userId && (r.status === "Draft" || r.status === "Returned"),
  );
  checks.push({
    key: "noPending",
    label: "No other cancellation request is pending",
    passed: otherOpen.length === 0,
    message:
      otherOpen.length === 0
        ? ownDraft
          ? `Your ${ownDraft.status === "Returned" ? "returned" : "draft"} request can be continued.`
          : "No other cancellation request is open."
        : `Cancellation request ${otherOpen[0].requestNo ?? otherOpen[0].id} is already ${otherOpen[0].status}.`,
  });

  const cheque = isChequeMode(receipt.paymentMode);
  const chequeBanked = cheque && deposit.blocked;
  checks.push({
    key: "cheque",
    label: "Cheque has not been banked or presented",
    passed: !cheque || !chequeBanked,
    message: !cheque
      ? "Not a cheque receipt."
      : chequeBanked
        ? "This cheque has been included in a deposit and cannot be cancelled until that deposit is reversed or rejected."
        : "Cheque receipt is not in a bank deposit. The clerk must declare that the cheque was never received or was returned.",
  });

  const age = daysSinceIssueYmd(receiptDateYmd(receipt));
  const withinAge = age <= RECEIPT_CANCELLATION_AGE_LIMIT_DAYS;
  checks.push({
    key: "age",
    label: "Receipt is within 180 days of the receipt date",
    passed: withinAge,
    message: withinAge
      ? `Receipt age is ${age} day${age === 1 ? "" : "s"} from ${receiptDateYmd(receipt)}, within the 180-day limit.`
      : `Receipt age is ${age} days from ${receiptDateYmd(receipt)}. A receipt cannot be cancelled after 180 days.`,
  });

  const firstFail = checks.find((c) => !c.passed) ?? null;
  const eligible = !firstFail;
  if (args.log) {
    await writeCancellationLog({
      receiptId: receipt.id,
      action: "EligibilityCheck",
      actor: args.actor ?? null,
      remark: JSON.stringify({
        eligible,
        checks: checks.map((c) => ({ key: c.key, passed: c.passed, message: c.message })),
        depositRef: deposit.depositRef,
      }),
      ip: args.ip ?? null,
    });
  }

  const details = await receiptDetails(receipt);
  return {
    receipt,
    checks,
    eligible,
    blockMessage: firstFail?.message ?? null,
    details,
    existingRequestId: ownDraft?.id ?? args.excludeRequestId ?? null,
  };
}

async function receiptDetails(receipt: ReceiptRow): Promise<Record<string, unknown>> {
  const locationId = receipt.collectionLocationId || receipt.yardId;
  const [yard] = await db.select({ name: yards.name }).from(yards).where(eq(yards.id, locationId)).limit(1);
  const [issuer] = await db
    .select({
      userName: users.name,
      employeeId: users.employeeId,
      empCode: employees.empId,
      firstName: employees.firstName,
      middleName: employees.middleName,
      surname: employees.surname,
    })
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, receipt.createdBy))
    .limit(1);
  const [withLicence] = await attachReceiptLicenceNos([receipt]);
  const generatedAt = await resolveReceiptGeneratedAt(receipt);
  const heads = isM05ConsolidatedReceipt(receipt)
    ? (parseM05ConsolidatedBreakdown(receipt.m03BreakdownJson)?.lines ?? []).map((line) => ({
        head: line.ledgerName,
        amount: Number(line.amount) + Number(line.cgst) + Number(line.sgst),
      }))
    : [{ head: receipt.revenueHead, amount: Number(receipt.totalAmount) }];
  const age = daysSinceIssueYmd(receiptDateYmd(receipt));
  return {
    id: receipt.id,
    receiptNo: receipt.receiptNo,
    receiptDate: receiptDateYmd(receipt),
    generatedAt,
    locationName: yard?.name ?? "—",
    revenueHead: isM05ConsolidatedReceipt(receipt) ? "Consolidated" : receipt.revenueHead,
    heads,
    payerName: receipt.payerName,
    licenceNo: (withLicence as { licenceNo?: string | null }).licenceNo ?? receipt.applicationRef ?? null,
    paymentMode: receipt.paymentMode,
    chequeNo: receipt.chequeNo,
    chequeDate: receipt.chequeDate,
    bankName: receipt.bankName,
    amount: receipt.amount,
    totalAmount: receipt.totalAmount,
    generatedByName: issuer?.firstName ? employeeName(issuer as { firstName: string; middleName: string | null; surname: string }) : issuer?.userName ?? receipt.createdBy,
    generatedByEmployeeId: issuer?.empCode ?? issuer?.employeeId ?? null,
    generatedByUserId: receipt.createdBy,
    accountingRef: receipt.sourceRecordId ?? receipt.gatewayRef ?? receipt.receiptNo,
    status: receipt.status,
    depositStatus: receipt.depositStatus ?? "Undeposited",
    cancellationStatus: receipt.cancellationStatus,
    ageDays: age,
    ageLimitDays: RECEIPT_CANCELLATION_AGE_LIMIT_DAYS,
  };
}

function assertClerk(actor: IrcarActor): void {
  if (!actor.canInitiate) throw new Error("Only the Head Office Account Clerk can initiate a cancellation request.");
}

function ymd(value: unknown): string {
  return String(value ?? "").trim().slice(0, 10);
}

function validateRequestFields(
  receipt: ReceiptRow,
  generatedAt: string,
  body: Record<string, unknown>,
  requireComplete: boolean,
): void {
  const caseType = String(body.caseType ?? "").trim() as CancellationCaseType;
  const online = isOnlineMode(receipt.paymentMode);
  if (requireComplete || caseType) {
    if (caseType !== "A" && caseType !== "B") throw new Error("Select case A or case B.");
    if (caseType === "A" && online) throw new Error("Case A applies only to a cash or cheque receipt.");
    if (caseType === "B" && !online) throw new Error("Case B applies only to an RTGS / NEFT receipt.");
  }
  if (!requireComplete) return;
  const reasonCategory = String(body.reasonCategory ?? "").trim();
  if (!CANCELLATION_REASON_CATEGORIES.includes(reasonCategory as (typeof CANCELLATION_REASON_CATEGORIES)[number])) {
    throw new Error("Select a reason category.");
  }
  if (String(body.reason ?? "").trim().length < 20) throw new Error("Detailed reason must be at least 20 characters.");
  if (!String(body.employeeExplanation ?? "").trim()) throw new Error("Employee explanation is required.");
  const generatedDay = generatedAt.slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  for (const [label, value] of [
    ["Date of employee's email", body.emailDate],
    ["Date of signed application", body.applicationDate],
  ] as const) {
    const d = ymd(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`${label} is required.`);
    if (d < generatedDay) throw new Error(`${label} cannot be before the receipt generation date.`);
    if (d > today) throw new Error(`${label} cannot be in the future.`);
  }
  if (body.declarationNoMoney !== true) throw new Error("Declaration is required: no money or cheque was received.");
  if (body.declarationNotDeposited !== true) throw new Error("Declaration is required: the receipt has not been deposited.");
  if (isChequeMode(receipt.paymentMode) && body.declarationCheque !== true) {
    throw new Error("Declaration is required: the cheque was never received or has been returned.");
  }
  if (online && body.declarationOnline !== true) {
    throw new Error("Declaration is required: the RTGS / NEFT amount was not received.");
  }
}

async function requiredDocumentsPresent(requestId: string, receipt: ReceiptRow): Promise<void> {
  const docs = await db
    .select({ documentType: receiptCancellationDocuments.documentType })
    .from(receiptCancellationDocuments)
    .where(eq(receiptCancellationDocuments.requestId, requestId));
  const have = new Set(docs.map((d) => d.documentType));
  for (const type of ["ReceiptCopy", "EmployeeEmail", "SignedApplication"]) {
    if (!have.has(type)) throw new Error("Upload every mandatory document before submitting.");
  }
  if (isOnlineMode(receipt.paymentMode) && !have.has("BankStatementExtract")) {
    throw new Error("Upload the bank statement extract showing that the RTGS / NEFT amount was not credited.");
  }
}

async function storeDocument(args: {
  requestId: string;
  documentType: string;
  fileName: string;
  contentType: string;
  buffer: Buffer;
  actor: IrcarActor;
  ip?: string | null;
}): Promise<void> {
  const hash = createHash("sha256").update(args.buffer).digest("hex");
  const safe = args.fileName.replace(/[^\w.\-]+/g, "_").slice(0, 80) || "document";
  const key = `receipt-cancellations/${args.requestId}/${args.documentType}-${nanoid()}-${safe}`;
  await getUploadBlobStore().put(key, args.buffer, args.contentType);
  const existing = await db
    .select()
    .from(receiptCancellationDocuments)
    .where(
      and(
        eq(receiptCancellationDocuments.requestId, args.requestId),
        eq(receiptCancellationDocuments.documentType, args.documentType),
      ),
    );
  for (const row of existing) {
    await db.delete(receiptCancellationDocuments).where(eq(receiptCancellationDocuments.id, row.id));
  }
  await db.insert(receiptCancellationDocuments).values({
    id: nanoid(),
    requestId: args.requestId,
    documentType: args.documentType,
    fileName: args.fileName,
    filePath: key,
    fileHash: hash,
    fileSize: args.buffer.length,
    contentType: args.contentType,
    uploadedBy: args.actor.userId,
    uploadedAt: nowIso(),
  });
  await writeCancellationLog({
    requestId: args.requestId,
    action: existing.length ? "DocumentReplaced" : "DocumentUploaded",
    actor: args.actor,
    remark: `${args.documentType}: ${args.fileName} (${args.buffer.length} bytes, sha256 ${hash})`,
    ip: args.ip ?? null,
  });
}

async function attachReceiptCopy(request: RequestRow, receipt: ReceiptRow, actor: IrcarActor, ip?: string | null): Promise<void> {
  const [yard] = await db
    .select({ name: yards.name })
    .from(yards)
    .where(eq(yards.id, receipt.collectionLocationId || receipt.yardId))
    .limit(1);
  const pdf = await buildIomsReceiptPdf({
    receipt,
    yardName: yard?.name ?? null,
    verifyBaseUrl: process.env.PUBLIC_APP_URL || "http://127.0.0.1:5000",
  });
  await storeDocument({
    requestId: request.id,
    documentType: "ReceiptCopy",
    fileName: `receipt-${receipt.receiptNo.replace(/[^\w.-]+/g, "_")}.pdf`,
    contentType: "application/pdf",
    buffer: pdf,
    actor,
    ip,
  });
}

export async function saveCancellationDraft(args: {
  actor: IrcarActor;
  requestId?: string;
  receiptNo: string;
  body: Record<string, unknown>;
  ip?: string | null;
}): Promise<RequestRow> {
  assertClerk(args.actor);
  const eligibility = await evaluateReceiptCancellationEligibility({
    receiptNo: args.receiptNo,
    excludeRequestId: args.requestId,
    actor: args.actor,
    ip: args.ip,
    log: true,
  });
  if (!eligibility.receipt || !eligibility.eligible) {
    throw new Error(eligibility.blockMessage || "This receipt cannot be cancelled.");
  }
  if (eligibility.receipt.createdBy === args.actor.userId) {
    throw new Error("The employee who generated the receipt cannot initiate its cancellation.");
  }
  const generatedAt = await resolveReceiptGeneratedAt(eligibility.receipt);
  validateRequestFields(eligibility.receipt, generatedAt, args.body, false);

  const ts = nowIso();
  let row: RequestRow;
  if (args.requestId) {
    const [existing] = await db
      .select()
      .from(receiptCancellationRequests)
      .where(eq(receiptCancellationRequests.id, args.requestId))
      .limit(1);
    if (!existing) throw new Error("Request not found.");
    if (existing.createdBy !== args.actor.userId) throw new Error("Only the initiating clerk can edit this request.");
    if (existing.status !== "Draft" && existing.status !== "Returned") {
      throw new Error("Only a draft or returned request can be edited.");
    }
    const [updated] = await db
      .update(receiptCancellationRequests)
      .set({
        caseType: String(args.body.caseType ?? existing.caseType ?? "") || null,
        reasonCategory: String(args.body.reasonCategory ?? "") || null,
        reason: String(args.body.reason ?? "") || null,
        employeeExplanation: String(args.body.employeeExplanation ?? "") || null,
        emailDate: ymd(args.body.emailDate) || null,
        applicationDate: ymd(args.body.applicationDate) || null,
        declarationNoMoney: args.body.declarationNoMoney === true,
        declarationNotDeposited: args.body.declarationNotDeposited === true,
        declarationCheque: args.body.declarationCheque === true,
        declarationOnline: args.body.declarationOnline === true,
        updatedAt: ts,
      })
      .where(eq(receiptCancellationRequests.id, existing.id))
      .returning();
    row = updated;
    await writeCancellationLog({
      requestId: row.id,
      receiptId: row.receiptId,
      requestNo: row.requestNo,
      action: "DraftSaved",
      oldStatus: existing.status,
      newStatus: row.status,
      actor: args.actor,
      ip: args.ip,
    });
  } else {
    const id = nanoid();
    const [created] = await db
      .insert(receiptCancellationRequests)
      .values({
        id,
        receiptId: eligibility.receipt.id,
        receiptNo: eligibility.receipt.receiptNo,
        generatedByUserId: eligibility.receipt.createdBy,
        generatedByEmployeeId: String(eligibility.details?.generatedByEmployeeId ?? "") || null,
        office: String(eligibility.details?.locationName ?? ""),
        locationId: eligibility.receipt.collectionLocationId || eligibility.receipt.yardId,
        caseType: String(args.body.caseType ?? "") || null,
        reasonCategory: String(args.body.reasonCategory ?? "") || null,
        reason: String(args.body.reason ?? "") || null,
        employeeExplanation: String(args.body.employeeExplanation ?? "") || null,
        emailDate: ymd(args.body.emailDate) || null,
        applicationDate: ymd(args.body.applicationDate) || null,
        declarationNoMoney: args.body.declarationNoMoney === true,
        declarationNotDeposited: args.body.declarationNotDeposited === true,
        declarationCheque: args.body.declarationCheque === true,
        declarationOnline: args.body.declarationOnline === true,
        status: "Draft",
        createdBy: args.actor.userId,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning();
    row = created;
    await attachReceiptCopy(row, eligibility.receipt, args.actor, args.ip);
    await writeCancellationLog({
      requestId: row.id,
      receiptId: row.receiptId,
      action: "DraftSaved",
      newStatus: "Draft",
      actor: args.actor,
      ip: args.ip,
    });
  }
  return row;
}

export async function uploadCancellationDocument(args: {
  actor: IrcarActor;
  requestId: string;
  documentType: string;
  fileName: string;
  contentType: string;
  buffer: Buffer;
  ip?: string | null;
}): Promise<void> {
  assertClerk(args.actor);
  const [request] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, args.requestId))
    .limit(1);
  if (!request) throw new Error("Request not found.");
  if (request.createdBy !== args.actor.userId) throw new Error("Only the initiating clerk can upload documents.");
  if (request.status !== "Draft" && request.status !== "Returned") {
    throw new Error("Documents can be changed only while the request is a draft or returned.");
  }
  if (!["EmployeeEmail", "SignedApplication", "BankStatementExtract"].includes(args.documentType)) {
    throw new Error("Unsupported document type.");
  }
  if (!ALLOWED_DOC_TYPES.has(args.contentType)) throw new Error("Documents must be PDF, JPG, or PNG.");
  if (args.buffer.length > MAX_DOC_BYTES) throw new Error("Each document must be 5 MB or smaller.");
  await storeDocument({ ...args, requestId: request.id });
}

export async function submitCancellationRequest(args: {
  actor: IrcarActor;
  requestId: string;
  ip?: string | null;
}): Promise<RequestRow> {
  assertClerk(args.actor);
  const [request] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, args.requestId))
    .limit(1);
  if (!request) throw new Error("Request not found.");
  if (request.createdBy !== args.actor.userId) throw new Error("Only the initiating clerk can submit this request.");
  if (request.status !== "Draft" && request.status !== "Returned") {
    throw new Error("Only a draft or returned request can be submitted.");
  }
  const [receipt] = await db.select().from(iomsReceipts).where(eq(iomsReceipts.id, request.receiptId)).limit(1);
  if (!receipt) throw new Error("Receipt not found.");
  const eligibility = await evaluateReceiptCancellationEligibility({
    receiptId: receipt.id,
    excludeRequestId: request.id,
    actor: args.actor,
    ip: args.ip,
    log: true,
  });
  if (!eligibility.eligible) throw new Error(eligibility.blockMessage || "This receipt cannot be cancelled.");
  const generatedAt = await resolveReceiptGeneratedAt(receipt);
  validateRequestFields(
    receipt,
    generatedAt,
    {
      caseType: request.caseType,
      reasonCategory: request.reasonCategory,
      reason: request.reason,
      employeeExplanation: request.employeeExplanation,
      emailDate: request.emailDate,
      applicationDate: request.applicationDate,
      declarationNoMoney: request.declarationNoMoney,
      declarationNotDeposited: request.declarationNotDeposited,
      declarationCheque: request.declarationCheque,
      declarationOnline: request.declarationOnline,
    },
    true,
  );
  await attachReceiptCopy(request, receipt, args.actor, args.ip);
  await requiredDocumentsPresent(request.id, receipt);
  const requestNo = request.requestNo || (await nextNumber("CNR"));
  const ts = nowIso();
  const [updated] = await db
    .update(receiptCancellationRequests)
    .set({
      requestNo,
      status: "PendingVerification",
      initiatedBy: args.actor.userId,
      initiatedAt: ts,
      updatedAt: ts,
    })
    .where(eq(receiptCancellationRequests.id, request.id))
    .returning();
  await db
    .update(iomsReceipts)
    .set({ cancellationStatus: "CancellationInProgress", cancellationRequestId: request.id })
    .where(eq(iomsReceipts.id, receipt.id));
  await writeCancellationLog({
    requestId: request.id,
    receiptId: receipt.id,
    requestNo,
    action: "Submitted",
    oldStatus: request.status,
    newStatus: "PendingVerification",
    actor: args.actor,
    ip: args.ip,
  });
  const accountants = await db
    .select({ userId: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .innerJoin(yards, eq(yards.id, employees.yardId))
    .where(
      and(
        eq(yards.type, "HO"),
        sql`lower(coalesce(${employees.section}, '')) = 'accounts section'`,
        sql`lower(${employees.designation}) = 'accountant'`,
      ),
    );
  await notifyIrcar({
    subject: "Receipt cancellation pending verification",
    text: `${requestNo} for receipt ${receipt.receiptNo} is pending verification.`,
    userIds: accountants.map((a) => a.userId),
  });
  return updated;
}

async function hoAccountsUserIds(designation: "accountant" | "account officer"): Promise<string[]> {
  const rows = await db
    .select({ userId: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .innerJoin(yards, eq(yards.id, employees.yardId))
    .where(
      and(
        eq(yards.type, "HO"),
        sql`lower(coalesce(${employees.section}, '')) = 'accounts section'`,
        designation === "accountant"
          ? sql`lower(${employees.designation}) = 'accountant'`
          : sql`lower(${employees.designation}) in ('account officer', 'accounts officer')`,
      ),
    );
  return rows.map((r) => r.userId);
}

async function releaseReceiptLock(receiptId: string): Promise<void> {
  await db
    .update(iomsReceipts)
    .set({ cancellationStatus: null, cancellationRequestId: null })
    .where(and(eq(iomsReceipts.id, receiptId), eq(iomsReceipts.cancellationStatus, "CancellationInProgress")));
}

export async function withdrawCancellationRequest(args: {
  actor: IrcarActor;
  requestId: string;
  ip?: string | null;
}): Promise<RequestRow> {
  assertClerk(args.actor);
  const [request] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, args.requestId))
    .limit(1);
  if (!request) throw new Error("Request not found.");
  if (request.createdBy !== args.actor.userId) throw new Error("Only the initiating clerk can withdraw this request.");
  if (request.status !== "PendingVerification") throw new Error("A request can be withdrawn only before verification.");
  const ts = nowIso();
  const [updated] = await db
    .update(receiptCancellationRequests)
    .set({ status: "Withdrawn", updatedAt: ts })
    .where(eq(receiptCancellationRequests.id, request.id))
    .returning();
  await releaseReceiptLock(request.receiptId);
  await writeCancellationLog({
    requestId: request.id,
    receiptId: request.receiptId,
    requestNo: request.requestNo,
    action: "Withdrawn",
    oldStatus: request.status,
    newStatus: "Withdrawn",
    actor: args.actor,
    ip: args.ip,
  });
  return updated;
}

export async function verifyCancellationRequest(args: {
  actor: IrcarActor;
  requestId: string;
  action: "verify" | "return" | "reject";
  remark: string;
  checklist: Record<string, boolean>;
  ip?: string | null;
}): Promise<RequestRow> {
  if (!args.actor.canVerify) throw new Error("Only the Head Office Accountant can verify a cancellation request.");
  const [request] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, args.requestId))
    .limit(1);
  if (!request) throw new Error("Request not found.");
  if (request.status !== "PendingVerification") throw new Error("This request is not pending verification.");
  if (request.initiatedBy === args.actor.userId || request.createdBy === args.actor.userId) {
    throw new Error("The clerk who initiated the request cannot verify it.");
  }
  if (request.generatedByUserId === args.actor.userId) {
    throw new Error("The employee who generated the receipt cannot verify its cancellation.");
  }
  const remark = args.remark.trim();
  const ts = nowIso();
  if (args.action === "verify") {
    const required = ["documentsReadable", "documentsMatch", "declarationsPresent", "eligibilityGreen"];
    if (required.some((key) => args.checklist[key] !== true)) {
      throw new Error("Tick every verification checklist item before verifying.");
    }
    const eligibility = await evaluateReceiptCancellationEligibility({
      receiptId: request.receiptId,
      excludeRequestId: request.id,
      actor: args.actor,
      ip: args.ip,
      log: true,
    });
    if (!eligibility.eligible) throw new Error(eligibility.blockMessage || "Eligibility check failed.");
    const [updated] = await db
      .update(receiptCancellationRequests)
      .set({
        status: "VerifiedPendingApproval",
        verifiedBy: args.actor.userId,
        verifiedAt: ts,
        verifierRemark: remark || null,
        verifierChecklistJson: JSON.stringify(args.checklist),
        updatedAt: ts,
      })
      .where(eq(receiptCancellationRequests.id, request.id))
      .returning();
    await writeCancellationLog({
      requestId: request.id,
      receiptId: request.receiptId,
      requestNo: request.requestNo,
      action: "Verified",
      oldStatus: request.status,
      newStatus: "VerifiedPendingApproval",
      actor: args.actor,
      remark: remark || JSON.stringify(args.checklist),
      ip: args.ip,
    });
    await notifyIrcar({
      subject: "Receipt cancellation pending approval",
      text: `${request.requestNo ?? request.id} for receipt ${request.receiptNo} is pending approval.`,
      userIds: await hoAccountsUserIds("account officer"),
    });
    return updated;
  }
  if (args.action === "return") {
    if (!remark) throw new Error("A remark is required to return the request.");
    const [updated] = await db
      .update(receiptCancellationRequests)
      .set({ status: "Returned", verifierRemark: remark, verifiedBy: args.actor.userId, verifiedAt: ts, updatedAt: ts })
      .where(eq(receiptCancellationRequests.id, request.id))
      .returning();
    await writeCancellationLog({
      requestId: request.id,
      receiptId: request.receiptId,
      requestNo: request.requestNo,
      action: "Returned",
      oldStatus: request.status,
      newStatus: "Returned",
      actor: args.actor,
      remark,
      ip: args.ip,
    });
    await notifyIrcar({
      subject: "Receipt cancellation returned",
      text: `${request.requestNo ?? request.id} for receipt ${request.receiptNo} was returned for correction. ${remark}`,
      userIds: [request.createdBy],
    });
    return updated;
  }
  if (remark.length < 15) throw new Error("Rejection reason must be at least 15 characters.");
  const [updated] = await db
    .update(receiptCancellationRequests)
    .set({
      status: "Rejected",
      decidedBy: args.actor.userId,
      decidedAt: ts,
      decisionReason: remark,
      updatedAt: ts,
    })
    .where(eq(receiptCancellationRequests.id, request.id))
    .returning();
  await releaseReceiptLock(request.receiptId);
  await writeCancellationLog({
    requestId: request.id,
    receiptId: request.receiptId,
    requestNo: request.requestNo,
    action: "Rejected",
    oldStatus: request.status,
    newStatus: "Rejected",
    actor: args.actor,
    remark,
    ip: args.ip,
  });
  await notifyIrcar({
    subject: "Receipt cancellation rejected",
    text: `${request.requestNo ?? request.id} for receipt ${request.receiptNo} was rejected. ${remark}`,
    userIds: [request.createdBy, request.generatedByUserId],
    locationId: request.locationId,
  });
  return updated;
}

async function reverseRentLedgerIfPosted(receipt: ReceiptRow): Promise<void> {
  if (String(receipt.sourceModule ?? "") !== "M-03" || !receipt.sourceRecordId) return;
  const invoiceIds = m03InvoiceIdsCoveredByReceipt(receipt);
  for (const invoiceId of invoiceIds) {
    const [collection] = await db
      .select()
      .from(rentDepositLedger)
      .where(
        and(
          eq(rentDepositLedger.receiptId, receipt.id),
          eq(rentDepositLedger.invoiceId, invoiceId),
          inArray(rentDepositLedger.entryType, ["Collection", "InterestCollection"]),
        ),
      )
      .limit(1);
    if (!collection) continue;
    const [already] = await db
      .select({ id: rentDepositLedger.id })
      .from(rentDepositLedger)
      .where(
        and(
          eq(rentDepositLedger.receiptId, receipt.id),
          eq(rentDepositLedger.invoiceId, invoiceId),
          eq(rentDepositLedger.entryType, "CancellationReversal"),
        ),
      )
      .limit(1);
    if (already) continue;
    const [inv] = await db.select().from(rentInvoices).where(eq(rentInvoices.id, invoiceId)).limit(1);
    if (!inv) continue;
    const prev = await latestRentDepositLedgerRowForInvoice(inv);
    const prevBal = prev != null ? Number(prev.balance ?? 0) : 0;
    const debit = Number(collection.credit ?? receipt.totalAmount ?? 0);
    const scope = rentInvoiceLedgerScope(inv);
    await db.insert(rentDepositLedger).values({
      id: nanoid(),
      tenantLicenceId: scope.ledgerTenantLicenceId,
      unifiedEntityId: scope.unifiedEntityId,
      assetId: inv.assetId,
      entryDate: new Date().toISOString().slice(0, 10),
      entryType: "CancellationReversal",
      debit,
      credit: 0,
      balance: prevBal + debit,
      invoiceId: inv.id,
      receiptId: receipt.id,
    });
    await db
      .update(rentDepositLedger)
      .set({ interestPaymentStatus: "Unpaid", settledReceiptId: null })
      .where(eq(rentDepositLedger.settledReceiptId, receipt.id));
  }
}

async function restoreDuesAfterCancellation(receipt: ReceiptRow): Promise<void> {
  if (String(receipt.sourceModule ?? "") === "M-03") {
    await reverseRentLedgerIfPosted(receipt);
    for (const invoiceId of m03InvoiceIdsCoveredByReceipt(receipt)) {
      await revertM03InvoicePaidAfterReceiptUnsettled(invoiceId, receipt.id, { unpaidStatus: "reopen" });
    }
  }
  if (String(receipt.sourceModule ?? "") === "M-02" && receipt.sourceRecordId) {
    const [licence] = await db
      .select()
      .from(traderLicences)
      .where(eq(traderLicences.id, receipt.sourceRecordId))
      .limit(1);
    if (licence?.receiptId === receipt.id) {
      const others = await db
        .select({ id: iomsReceipts.id })
        .from(iomsReceipts)
        .where(
          and(
            eq(iomsReceipts.sourceModule, "M-02"),
            eq(iomsReceipts.sourceRecordId, licence.id),
            inArray(iomsReceipts.status, ["Paid", "Reconciled"]),
          ),
        );
      if (!others.some((r) => r.id !== receipt.id)) {
        await db.update(traderLicences).set({ receiptId: null }).where(eq(traderLicences.id, licence.id));
      }
    }
  }
  const [txn] = await db
    .select()
    .from(marketTransactions)
    .where(eq(marketTransactions.receiptId, receipt.id))
    .limit(1);
  if (txn) {
    const others = await db
      .select({ id: iomsReceipts.id })
      .from(iomsReceipts)
      .where(
        and(
          eq(iomsReceipts.sourceRecordId, txn.id),
          inArray(iomsReceipts.status, ["Paid", "Reconciled"]),
        ),
      );
    if (others.length === 0) {
      await db.update(marketTransactions).set({ receiptId: null }).where(eq(marketTransactions.id, txn.id));
    }
  }
  const credits = await db
    .select()
    .from(premisesSdLedgerEntries)
    .where(eq(premisesSdLedgerEntries.linkedDocId, receipt.id));
  for (const credit of credits) {
    if (Number(credit.creditAmount ?? 0) <= 0) continue;
    const [already] = await db
      .select({ id: premisesSdLedgerEntries.id })
      .from(premisesSdLedgerEntries)
      .where(
        and(
          eq(premisesSdLedgerEntries.linkedDocId, receipt.id),
          eq(premisesSdLedgerEntries.linkedDocType, "ReceiptCancellation"),
        ),
      )
      .limit(1);
    if (already) continue;
    await db.insert(premisesSdLedgerEntries).values({
      id: nanoid(),
      yardId: credit.yardId,
      payerType: credit.payerType,
      payerRefId: credit.payerRefId,
      unifiedEntityId: credit.unifiedEntityId,
      entryDate: new Date().toISOString().slice(0, 10),
      particulars: `Cancellation reversal of receipt ${receipt.receiptNo}`,
      linkedDocType: "ReceiptCancellation",
      linkedDocId: receipt.id,
      linkedDocNo: receipt.receiptNo,
      premisesLabel: credit.premisesLabel,
      assetId: credit.assetId,
      creditAmount: 0,
      debitAmount: Number(credit.creditAmount ?? 0),
      createdAt: nowIso(),
    });
  }
}

export async function decideCancellationRequest(args: {
  actor: IrcarActor;
  requestId: string;
  action: "approve" | "reject";
  reason: string;
  ip?: string | null;
}): Promise<RequestRow> {
  if (!args.actor.canApprove) throw new Error("Only the Head Office Account Officer can approve or reject finally.");
  const [request] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, args.requestId))
    .limit(1);
  if (!request) throw new Error("Request not found.");
  if (request.status !== "VerifiedPendingApproval") throw new Error("This request is not pending approval.");
  if ([request.createdBy, request.initiatedBy, request.verifiedBy, request.generatedByUserId].includes(args.actor.userId)) {
    throw new Error("The approver must be a different person from the clerk, the accountant, and the employee who generated the receipt.");
  }
  const reason = args.reason.trim();
  const ts = nowIso();
  const eligibility = await evaluateReceiptCancellationEligibility({
    receiptId: request.receiptId,
    excludeRequestId: request.id,
    actor: args.actor,
    ip: args.ip,
    log: true,
  });

  if (args.action === "reject") {
    if (reason.length < 15) throw new Error("Rejection reason must be at least 15 characters.");
    const [updated] = await db
      .update(receiptCancellationRequests)
      .set({ status: "Rejected", decidedBy: args.actor.userId, decidedAt: ts, decisionReason: reason, updatedAt: ts })
      .where(eq(receiptCancellationRequests.id, request.id))
      .returning();
    await releaseReceiptLock(request.receiptId);
    await writeCancellationLog({
      requestId: request.id,
      receiptId: request.receiptId,
      requestNo: request.requestNo,
      action: "Rejected",
      oldStatus: request.status,
      newStatus: "Rejected",
      actor: args.actor,
      remark: `${reason} | eligibility ${eligibility.eligible ? "passed" : eligibility.blockMessage}`,
      ip: args.ip,
    });
    await notifyIrcar({
      subject: "Receipt cancellation rejected",
      text: `${request.requestNo ?? request.id} for receipt ${request.receiptNo} was rejected. ${reason}`,
      userIds: [request.createdBy, request.verifiedBy, request.generatedByUserId],
      locationId: request.locationId,
    });
    return updated;
  }

  if (!eligibility.eligible || !eligibility.receipt) {
    throw new Error(eligibility.blockMessage || "Eligibility check failed. The receipt cannot be cancelled.");
  }
  const cancellationRef = await nextNumber("CAN");
  const reversalRef = await nextNumber("REV");
  const receipt = eligibility.receipt;

  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(receiptCancellationRequests)
      .where(eq(receiptCancellationRequests.id, request.id))
      .limit(1);
    if (!locked || locked.status !== "VerifiedPendingApproval") {
      throw new Error("This request is no longer pending approval.");
    }
    await tx
      .update(iomsReceipts)
      .set({
        status: "Cancelled",
        cancellationStatus: "Cancelled",
        cancellationRef,
        reversalRef,
        cancelledAt: ts,
        cancelledApprovedByName: args.actor.name,
        cancellationRequestId: request.id,
      })
      .where(eq(iomsReceipts.id, receipt.id));
    await tx.insert(accountingReversals).values({
      id: nanoid(),
      reversalRef,
      originalEntryId: receipt.id,
      requestId: request.id,
      receiptId: receipt.id,
      amount: Number(receipt.totalAmount ?? 0),
      postedAt: ts,
      postedBy: args.actor.userId,
    });
    await tx
      .update(receiptCancellationRequests)
      .set({
        status: "ApprovedCancelled",
        decidedBy: args.actor.userId,
        decidedAt: ts,
        decisionReason: reason || "Approved",
        cancellationRef,
        reversalRef,
        cancelledAt: ts,
        updatedAt: ts,
      })
      .where(eq(receiptCancellationRequests.id, request.id));
  });

  try {
    await restoreDuesAfterCancellation({ ...receipt, status: "Cancelled" });
  } catch (e) {
    await writeCancellationLog({
      requestId: request.id,
      receiptId: receipt.id,
      requestNo: request.requestNo,
      action: "DuesRestoreFailed",
      actor: args.actor,
      remark: e instanceof Error ? e.message : "Dues restoration failed after cancellation.",
      ip: args.ip,
    });
    throw e;
  }

  const [approved] = await db
    .select()
    .from(receiptCancellationRequests)
    .where(eq(receiptCancellationRequests.id, request.id))
    .limit(1);
  const recordPdf = await buildCancellationRecordPdf(approved, receipt, args.actor);
  await storeDocument({
    requestId: request.id,
    documentType: "CancellationRecord",
    fileName: `${cancellationRef.replace(/\//g, "-")}.pdf`,
    contentType: "application/pdf",
    buffer: recordPdf,
    actor: args.actor,
    ip: args.ip,
  });
  await writeCancellationLog({
    requestId: request.id,
    receiptId: receipt.id,
    requestNo: request.requestNo,
    action: "Approved",
    oldStatus: request.status,
    newStatus: "ApprovedCancelled",
    actor: args.actor,
    remark: `${reason || "Approved"} | ${cancellationRef} | ${reversalRef}`,
    ip: args.ip,
  });
  await writeCancellationLog({
    requestId: request.id,
    receiptId: receipt.id,
    requestNo: request.requestNo,
    action: "CancellationExecuted",
    oldStatus: receipt.status,
    newStatus: "Cancelled",
    actor: args.actor,
    remark: reversalRef,
    ip: args.ip,
  });
  await notifyIrcar({
    subject: "Receipt cancelled – Null and Void",
    text: `Receipt ${receipt.receiptNo} was cancelled as ${cancellationRef}. Reversal ${reversalRef}. Cancellation never results in a refund.`,
    userIds: [request.createdBy, request.verifiedBy, request.generatedByUserId],
    locationId: request.locationId,
  });
  return approved;
}

async function emailsForUserIds(ids: Array<string | null | undefined>): Promise<string[]> {
  const unique = Array.from(new Set(ids.filter((v): v is string => Boolean(v))));
  if (unique.length === 0) return [];
  const rows = await db.select({ email: users.email }).from(users).where(inArray(users.id, unique));
  return rows.map((r) => r.email).filter((e) => e.includes("@"));
}

async function notifyIrcar(args: {
  subject: string;
  text: string;
  userIds: Array<string | null | undefined>;
  locationId?: string | null;
}): Promise<void> {
  await storage.createActivityLog({
    action: args.subject,
    module: "Receipts",
    user: "IRCAR",
    timestamp: nowIso(),
    details: args.text,
  }).catch(() => {});
  const recipients = await emailsForUserIds(args.userIds);
  if (args.locationId) {
    const [yard] = await db.select({ email: yards.email }).from(yards).where(eq(yards.id, args.locationId)).limit(1);
    if (yard?.email?.includes("@")) recipients.push(yard.email);
  }
  const unique = Array.from(new Set(recipients));
  if (unique.length === 0) return;
  try {
    await sendSmtpMail({
      to: unique[0],
      cc: unique.slice(1),
      subject: args.subject,
      text: args.text,
    });
  } catch {
    // SMTP is optional; the activity log is the in-app notice.
  }
}

export async function listCancellationRequests(actor: IrcarActor): Promise<RequestRow[]> {
  if (!actor.canView) return [];
  const rows = await db.select().from(receiptCancellationRequests).orderBy(desc(receiptCancellationRequests.updatedAt));
  if (actor.canInitiate) return rows.filter((r) => r.createdBy === actor.userId);
  return rows.filter((r) => r.status !== "Draft" || actor.isAdmin);
}

export async function listCancellationRegister(
  actor: IrcarActor,
  filters: {
    from?: string;
    to?: string;
    locationId?: string;
    revenueHead?: string;
    status?: string;
    user?: string;
    q?: string;
  },
): Promise<Array<RequestRow & Record<string, unknown>>> {
  if (!actor.canView) return [];
  const rows = await db.select().from(receiptCancellationRequests).orderBy(desc(receiptCancellationRequests.updatedAt));
  const receiptIds = Array.from(new Set(rows.map((r) => r.receiptId)));
  const receipts =
    receiptIds.length === 0
      ? []
      : await db.select().from(iomsReceipts).where(inArray(iomsReceipts.id, receiptIds));
  const receiptById = new Map(receipts.map((r) => [r.id, r]));
  const userIds = Array.from(
    new Set(rows.flatMap((r) => [r.initiatedBy, r.verifiedBy, r.decidedBy, r.createdBy]).filter((v): v is string => Boolean(v))),
  );
  const people =
    userIds.length === 0 ? [] : await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds));
  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const q = String(filters.q ?? "").trim().toLowerCase();
  return rows
    .filter((row) => {
      const receipt = receiptById.get(row.receiptId);
      const day = String(row.initiatedAt ?? row.createdAt).slice(0, 10);
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
      if (filters.locationId && row.locationId !== filters.locationId) return false;
      if (filters.status && row.status !== filters.status) return false;
      if (
        filters.revenueHead &&
        receipt &&
        String(receipt.revenueHead ?? "").trim().toLowerCase() !== filters.revenueHead.trim().toLowerCase()
      ) {
        return false;
      }
      if (filters.user) {
        const names = [row.initiatedBy, row.verifiedBy, row.decidedBy, row.createdBy]
          .map((id) => (id ? nameById.get(id) ?? id : ""))
          .join(" ")
          .toLowerCase();
        if (!names.includes(filters.user.toLowerCase())) return false;
      }
      if (q) {
        const hay = `${row.requestNo ?? ""} ${row.cancellationRef ?? ""} ${row.receiptNo} ${receipt?.payerName ?? ""} ${row.reason ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((row) => {
      const receipt = receiptById.get(row.receiptId);
      return {
        ...row,
        receiptDate: String(receipt?.createdAt ?? "").slice(0, 10),
        payerName: receipt?.payerName ?? null,
        revenueHead: receipt?.revenueHead ?? null,
        paymentMode: receipt?.paymentMode ?? null,
        totalAmount: receipt?.totalAmount ?? null,
        locationName: row.office,
        initiatedByName: row.initiatedBy ? nameById.get(row.initiatedBy) ?? row.initiatedBy : null,
        verifiedByName: row.verifiedBy ? nameById.get(row.verifiedBy) ?? row.verifiedBy : null,
        decidedByName: row.decidedBy ? nameById.get(row.decidedBy) ?? row.decidedBy : null,
        receiptIdForPrint: row.receiptId,
      };
    });
}

export async function getCancellationRequestBundle(id: string, actor: IrcarActor) {
  const [request] = await db.select().from(receiptCancellationRequests).where(eq(receiptCancellationRequests.id, id)).limit(1);
  if (!request) return null;
  if (request.status === "Draft" && request.createdBy !== actor.userId && !actor.isAdmin) return null;
  const eligibility = await evaluateReceiptCancellationEligibility({
    receiptId: request.receiptId,
    excludeRequestId: request.id,
    actor,
    log: false,
  });
  const documents = await db
    .select()
    .from(receiptCancellationDocuments)
    .where(eq(receiptCancellationDocuments.requestId, request.id));
  const logs = await db
    .select()
    .from(receiptCancellationLog)
    .where(eq(receiptCancellationLog.requestId, request.id))
    .orderBy(receiptCancellationLog.createdAt);
  const userIds = [request.initiatedBy, request.verifiedBy, request.decidedBy, request.createdBy].filter(
    (v): v is string => Boolean(v),
  );
  const people =
    userIds.length === 0
      ? []
      : await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds));
  const nameById = new Map(people.map((p) => [p.id, p.name]));
  return {
    request,
    details: eligibility.details,
    checks: eligibility.checks,
    eligible: eligibility.eligible,
    blockMessage: eligibility.blockMessage,
    documents: documents.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      fileName: d.fileName,
      fileSize: d.fileSize,
      uploadedAt: d.uploadedAt,
    })),
    logs,
    names: {
      initiatedBy: request.initiatedBy ? nameById.get(request.initiatedBy) ?? request.initiatedBy : null,
      verifiedBy: request.verifiedBy ? nameById.get(request.verifiedBy) ?? request.verifiedBy : null,
      decidedBy: request.decidedBy ? nameById.get(request.decidedBy) ?? request.decidedBy : null,
    },
  };
}

export async function readCancellationDocument(documentId: string): Promise<{
  fileName: string;
  contentType: string;
  buffer: Buffer;
} | null> {
  const [doc] = await db
    .select()
    .from(receiptCancellationDocuments)
    .where(eq(receiptCancellationDocuments.id, documentId))
    .limit(1);
  if (!doc) return null;
  const buffer = await getUploadBlobStore().get(doc.filePath);
  if (!buffer) return null;
  return { fileName: doc.fileName, contentType: doc.contentType || "application/octet-stream", buffer };
}
