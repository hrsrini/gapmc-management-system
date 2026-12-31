/**
 * Casual Leave, Restricted Holidays and Special Holidays entered, approved, cancelled or revised after the year they fall in.
 *
 * By then employee_leave_balances holds the new year's balance, so it must not be used or changed.
 * The leave is checked against what was left when its own year closed, and records a 0-day debit.
 */
import { and, asc, eq, like } from "drizzle-orm";
import { leaveTypeDisplayName } from "@shared/hr-leave-display";
import { todayYmdIst } from "@shared/premises-allocation";
import { auditLog, employeeLeaveBalances, leaveRequests } from "@shared/db-schema";
import type { db } from "./db";

type Executor = Pick<typeof db, "select">;
type LeaveRow = typeof leaveRequests.$inferSelect;

const round2 = (n: number) => Math.round(n * 100) / 100;

function recordedDebit(l: LeaveRow): number {
  return l.debitFromSetOffDays != null || l.debitFromBalanceDays != null
    ? Number(l.debitFromSetOffDays ?? 0) + Number(l.debitFromBalanceDays ?? 0)
    : Number(l.debitDays ?? 0);
}

/** The balance when the year closed: the 31 December lapse record, else a balance not changed since that year. */
async function balanceAtYearClose(
  ex: Executor,
  employeeId: string,
  leaveType: string,
  year: string,
): Promise<{ days: number; closedAt: number } | null> {
  const lapses = await ex
    .select({ recordId: auditLog.recordId, afterValue: auditLog.afterValue, createdAt: auditLog.createdAt })
    .from(auditLog)
    .where(and(eq(auditLog.action, "LeaveYearEndLapse"), like(auditLog.recordId, `leave_lapse:%:${year}-12-31`)))
    .orderBy(asc(auditLog.createdAt));
  if (lapses.length > 0) {
    // The job writes a record only for balances above zero, so no record of their own means nothing was left.
    const own = lapses.filter((r) => r.recordId === `leave_lapse:${employeeId}:${leaveType}:${year}-12-31`);
    const days = own.reduce((sum, r) => sum + Number((r.afterValue as { lapsedDays?: number } | null)?.lapsedDays ?? 0), 0);
    return { days, closedAt: Date.parse((own[own.length - 1] ?? lapses[0]!).createdAt) };
  }

  const [bal] = await ex
    .select()
    .from(employeeLeaveBalances)
    .where(and(eq(employeeLeaveBalances.employeeId, employeeId), eq(employeeLeaveBalances.leaveType, leaveType)))
    .limit(1);
  const changedAt = Date.parse(String(bal?.updatedAt ?? ""));
  if (!bal || !Number.isFinite(changedAt) || todayYmdIst(new Date(changedAt)).slice(0, 4) !== year) return null;
  return { days: Number(bal.balanceDays ?? 0), closedAt: Date.parse(`${Number(year) + 1}-01-01T00:00:00+05:30`) };
}

/**
 * Days still available for a closed year: the balance when it closed, less that year's leave approved since,
 * plus days given back since by a cancellation or revision. Null when the closing balance is not recorded.
 */
export async function getClosedYearBalance(
  ex: Executor,
  params: {
    employeeId: string;
    leaveType: string;
    fromDate: string;
    /** The leave being replaced by a revision: its days become available again. */
    revisedFromLeaveId?: string | null;
  },
): Promise<number | null> {
  const leaveType = params.leaveType.trim().toUpperCase();
  const year = params.fromDate.slice(0, 4);
  const close = await balanceAtYearClose(ex, params.employeeId, leaveType, year);
  if (!close) return null;

  const all = await ex.select().from(leaveRequests).where(eq(leaveRequests.employeeId, params.employeeId));
  const byId = new Map(all.map((l) => [l.id, l]));
  const sinceClose = (ts: string | null | undefined) => Date.parse(String(ts ?? "")) >= close.closedAt;

  let days = close.days;
  for (const l of all) {
    if (l.leaveType !== leaveType || !l.fromDate.startsWith(`${year}-`)) continue;
    const replaced = l.id === params.revisedFromLeaveId;
    if (sinceClose(l.approvedAt)) {
      if (l.status === "Approved" && !replaced) days -= Number(l.debitDays ?? 0);
      continue;
    }
    const givenBack =
      replaced ||
      (l.status === "Cancelled" && sinceClose(l.cancelledAt)) ||
      (l.status === "Superseded" && sinceClose(byId.get(l.supersededByLeaveId ?? "")?.approvedAt));
    // Leave cancelled while Pending or Verified was never debited. Older approvals have only an order date.
    if (givenBack && (l.approvedAt || l.orderDate)) days += recordedDebit(l);
  }
  return Math.max(0, round2(days));
}

/** Thrown inside the approval transaction; the message is shown to the approver. */
export class LeaveClosedYearError extends Error {}

export function closedYearBalanceMessage(
  leaveType: string,
  fromDate: string,
  available: number | null,
  requestedDays: number,
): string | null {
  const year = fromDate.slice(0, 4);
  const name = leaveTypeDisplayName(leaveType);
  if (available == null) {
    return `The ${name} balance left on 31/12/${year} is not recorded, so this leave cannot be checked. Please contact HR.`;
  }
  if (requestedDays <= available + 1e-9) return null;
  return `${name} left for ${year} is ${available} day(s), ${requestedDays} requested. Leave dated in ${year} cannot be taken from the current year's balance.`;
}
