/**
 * Casual Leave, Restricted Holidays and Special Holidays applied for or approved before the year they fall in.
 *
 * employee_leave_balances holds one balance per leave type with no year, and it lapses on 31 December.
 * So a leave dated in a later year is checked against that year's entitlement, nothing is taken from the
 * current balance on approval (the leave records a 0-day debit), and the 1 January credit is reduced by it.
 */
import { and, eq, inArray, like } from "drizzle-orm";
import { leaveTypeDisplayName } from "@shared/hr-leave-display";
import { employeeLeaveBalances, employees, leaveRequests } from "@shared/db-schema";
import { db } from "./db";
import { proRataFactorForPeriod } from "./hr-leave-validation";
import { type getMergedSystemConfig, parseSystemConfigNumber } from "./system-config";

type Executor = Pick<typeof db, "select" | "update" | "insert">;
type SystemConfig = Awaited<ReturnType<typeof getMergedSystemConfig>>;

/** PwD / PwBD category → higher CL entitlement. */
export function employeeIsPwdForCl(category: string | null | undefined): boolean {
  const c = String(category ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  return c === "pwd" || c === "pwbd" || c === "pwd." || c.includes("pwbd") || c.includes("personswithdisabilit");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

type YearlyLeaveType = "CL" | "RH" | "SPL_H";

/** Days of Casual Leave, Restricted Holiday or Special Holiday an employee is credited with for a calendar year. */
export function yearlyEntitlementDays(
  leaveType: YearlyLeaveType,
  emp: { category?: string | null; joiningDate?: string | null },
  year: string,
  cfg: SystemConfig,
): number {
  const key =
    leaveType === "RH"
      ? "leave_rh_entitlement_per_year"
      : leaveType === "SPL_H"
        ? "leave_spl_h_credit_year_days"
        : employeeIsPwdForCl(emp.category)
          ? "leave_cl_credit_year_days_pwd"
          : "leave_cl_credit_year_days";
  const base = parseSystemConfigNumber(cfg, key);
  return round2(base * proRataFactorForPeriod(emp.joiningDate, `${year}-01-01`, `${year}-12-31`));
}

/** Entitlement for the year the leave falls in, and the days other leaves already take from it. */
export async function getYearlyEntitlementUsage(
  ex: Executor,
  params: {
    employeeId: string;
    leaveType: string;
    fromDate: string;
    /** Applying counts open applications too; approving counts approved leave only. */
    statuses: string[];
    excludeLeaveId?: string | string[] | null;
    /** Read before opening a transaction, so this does not need a second connection. */
    cfg: SystemConfig;
  },
): Promise<{ year: string; entitlement: number; used: number }> {
  const leaveType = params.leaveType.trim().toUpperCase() as YearlyLeaveType;
  const year = params.fromDate.slice(0, 4);
  const [emp] = await ex
    .select({ category: employees.category, joiningDate: employees.joiningDate })
    .from(employees)
    .where(eq(employees.id, params.employeeId))
    .limit(1);
  if (!emp) throw new Error("Employee not found");
  const rows = await ex
    .select({ id: leaveRequests.id, debitDays: leaveRequests.debitDays })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, params.employeeId),
        eq(leaveRequests.leaveType, leaveType),
        inArray(leaveRequests.status, params.statuses),
        like(leaveRequests.fromDate, `${year}-%`),
      ),
    );
  const excluded = new Set(
    (Array.isArray(params.excludeLeaveId) ? params.excludeLeaveId : [params.excludeLeaveId])
      .map((id) => String(id ?? "").trim())
      .filter(Boolean),
  );
  const used = rows
    .filter((r) => !excluded.has(r.id))
    .reduce((sum, r) => sum + Number(r.debitDays ?? 0), 0);
  return { year, entitlement: yearlyEntitlementDays(leaveType, emp, year, params.cfg), used: round2(used) };
}

/** Thrown inside the approval transaction; the message is shown to the approver. */
export class LeaveYearEntitlementError extends Error {}

export function yearlyEntitlementExceededMessage(
  leaveType: string,
  usage: { year: string; entitlement: number; used: number },
  requestedDays: number,
): string | null {
  if (usage.used + requestedDays <= usage.entitlement + 1e-9) return null;
  return `${leaveTypeDisplayName(leaveType)} for ${usage.year} is limited to ${usage.entitlement} day(s): ${usage.used} already used or applied for, ${requestedDays} requested.`;
}

/**
 * 1 January credit: set the balance to the year's entitlement less leave already approved for that year,
 * and record the debit on those leaves so a later cancellation or revision gives the days back.
 * Running it twice on the same day gives the same result.
 */
export async function creditYearlyLeave(
  employeeId: string,
  leaveType: YearlyLeaveType,
  entitlement: number,
  year: string,
  newId: () => string,
): Promise<{ before: number; after: number; approvedInAdvance: number }> {
  return db.transaction(async (tx) => {
    const approved = await tx
      .select()
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          eq(leaveRequests.leaveType, leaveType),
          eq(leaveRequests.status, "Approved"),
          like(leaveRequests.fromDate, `${year}-%`),
        ),
      );
    const approvedInAdvance = round2(approved.reduce((sum, l) => sum + Number(l.debitDays ?? 0), 0));
    const after = Math.max(0, round2(entitlement - approvedInAdvance));
    const updatedAt = new Date().toISOString();

    const [existing] = await tx
      .select()
      .from(employeeLeaveBalances)
      .where(and(eq(employeeLeaveBalances.employeeId, employeeId), eq(employeeLeaveBalances.leaveType, leaveType)))
      .limit(1);
    if (existing) {
      await tx
        .update(employeeLeaveBalances)
        .set({ balanceDays: after, updatedAt })
        .where(eq(employeeLeaveBalances.id, existing.id));
    } else {
      await tx.insert(employeeLeaveBalances).values({ id: newId(), employeeId, leaveType, balanceDays: after, updatedAt });
    }

    for (const l of approved) {
      const debit = Number(l.debitDays ?? 0);
      if (Number(l.debitFromSetOffDays ?? 0) + Number(l.debitFromBalanceDays ?? 0) + 1e-9 >= debit) continue;
      await tx
        .update(leaveRequests)
        .set({ debitFromSetOffDays: 0, debitFromBalanceDays: debit })
        .where(eq(leaveRequests.id, l.id));
    }
    return { before: existing ? Number(existing.balanceDays ?? 0) : 0, after, approvedInAdvance };
  });
}
