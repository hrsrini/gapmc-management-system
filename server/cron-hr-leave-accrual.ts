/**
 * US-M01-005: scheduled leave credits + EL cap warning + EL set-off settlement.
 *
 * Credit calendar (Active employees):
 * - EL: 1 Jan & 1 Jul (half-year; set-off rules when balance > threshold)
 * - HPL: 1 Jan & 1 Jul (half-year credit)
 * - CL / RH / SPL_H: 1 Jan (fresh year credit); unused balance lapses on 31 Dec
 *
 * CL amount: standard config vs PwD/PwBD (employee.category).
 */
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { auditLog, employees, employeeLeaveBalances } from "@shared/db-schema";
import { getMergedSystemConfig } from "./system-config";
import { parseSystemConfigNumber } from "./system-config";
import { sendNotificationStub } from "./notify";
import { writeAuditLogSystem } from "./audit";
import { proRataFactorForPeriod } from "./hr-leave-validation";
import { todayYmdIst } from "@shared/premises-allocation";
import { creditYearlyLeave, employeeIsPwdForCl, yearlyEntitlementDays } from "./hr-leave-next-year";

const nowIso = () => new Date().toISOString();

async function upsertBalance(
  employeeId: string,
  leaveType: string,
  deltaDays: number,
): Promise<{ before: number; after: number }> {
  const [existing] = await db
    .select()
    .from(employeeLeaveBalances)
    .where(and(eq(employeeLeaveBalances.employeeId, employeeId), eq(employeeLeaveBalances.leaveType, leaveType)))
    .limit(1);
  const before = existing ? Number(existing.balanceDays ?? 0) : 0;
  const after = before + deltaDays;
  const ts = nowIso();
  if (existing) {
    await db
      .update(employeeLeaveBalances)
      .set({ balanceDays: after, updatedAt: ts })
      .where(eq(employeeLeaveBalances.id, existing.id));
  } else {
    await db.insert(employeeLeaveBalances).values({
      id: cryptoId(),
      employeeId,
      leaveType,
      balanceDays: after,
      updatedAt: ts,
    });
  }
  return { before, after };
}

function cryptoId(): string {
  return `lb_${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
}

function previousYmdIst(ymd: string): string {
  const noonIst = new Date(`${ymd}T12:00:00+05:30`);
  return todayYmdIst(new Date(noonIst.getTime() - 24 * 60 * 60 * 1000));
}

async function accrualRecordExists(recordId: string): Promise<boolean> {
  const [row] = await db.select({ id: auditLog.id }).from(auditLog).where(eq(auditLog.recordId, recordId)).limit(1);
  return Boolean(row);
}

export function isLeaveCloseDay(ymd: string): boolean {
  const md = ymd.slice(5);
  return md === "06-30" || md === "12-31";
}

function isCloseDay(ymd: string): boolean {
  return isLeaveCloseDay(ymd);
}

function isCreditDay(ymd: string): boolean {
  const md = ymd.slice(5);
  return md === "01-01" || md === "07-01";
}

function halfYearEndForCreditStart(monthDay: string, year: string): string {
  // Credit on 01-01 applies to Jan–Jun → set-off expires / settles 06-30
  // Credit on 07-01 applies to Jul–Dec → settles 12-31
  return monthDay === "01-01" ? `${year}-06-30` : `${year}-12-31`;
}

const YEAR_LAPSE_TYPES = ["CL", "RH", "SPL_H"] as const;

export async function runHrLeaveAccrual(asOfYmd = todayYmdIst()): Promise<{
  credited: number;
  warnings: number;
  settled: number;
  lapsed: number;
}> {
  const today = asOfYmd;
  const monthDay = today.slice(5); // MM-DD
  const year = today.slice(0, 4);
  const cfg = await getMergedSystemConfig();
  const elHalf = parseSystemConfigNumber(cfg, "leave_el_credit_half_year_days");
  const hplHalf = parseSystemConfigNumber(cfg, "leave_hpl_credit_half_year_days");
  const elCap = parseSystemConfigNumber(cfg, "leave_el_cap_days") || 300;
  const elSetOffThreshold = parseSystemConfigNumber(cfg, "leave_el_setoff_threshold_days") || 285;

  const list = await db.select().from(employees).where(eq(employees.status, "Active"));
  let credited = 0;
  let warnings = 0;
  let settled = 0;
  let lapsed = 0;

  const doElHalf = monthDay === "01-01" || monthDay === "07-01";
  const doHplHalf = monthDay === "01-01" || monthDay === "07-01";
  const doYearStartCredit = monthDay === "01-01";
  const doYearEndLapse = monthDay === "12-31";
  const doElSetOffSettle = monthDay === "06-30" || monthDay === "12-31";
  const closeAlreadyDone = isCloseDay(today) && (await accrualRecordExists(`leave_accrual_run:close:${today}`));
  const creditAlreadyDone = isCreditDay(today) && (await accrualRecordExists(`leave_accrual_run:credit:${today}`));

  // 31 Dec: unused CL / RH / Special Holiday lapse (do not carry forward).
  if (doYearEndLapse && !closeAlreadyDone) {
    for (const e of list) {
      for (const leaveType of YEAR_LAPSE_TYPES) {
        const [bal] = await db
          .select()
          .from(employeeLeaveBalances)
          .where(and(eq(employeeLeaveBalances.employeeId, e.id), eq(employeeLeaveBalances.leaveType, leaveType)))
          .limit(1);
        if (!bal) continue;
        const before = Number(bal.balanceDays ?? 0);
        if (before <= 0) continue;
        await db
          .update(employeeLeaveBalances)
          .set({ balanceDays: 0, updatedAt: nowIso() })
          .where(eq(employeeLeaveBalances.id, bal.id));
        lapsed += 1;
        await writeAuditLogSystem({
          module: "M-01",
          action: "LeaveYearEndLapse",
          recordId: `leave_lapse:${e.id}:${leaveType}:${today}`,
          afterValue: {
            employeeId: e.id,
            leaveType,
            lapsedDays: before,
            after: 0,
            date: today,
            rule: "Unused balance does not carry forward to next calendar year",
          },
        });
      }
    }
  }

  // End-of-half-year: credit remaining set-off into balance (≤300), then clear set-off
  if (doElSetOffSettle && !closeAlreadyDone) {
    for (const e of list) {
      const [elBal] = await db
        .select()
        .from(employeeLeaveBalances)
        .where(and(eq(employeeLeaveBalances.employeeId, e.id), eq(employeeLeaveBalances.leaveType, "EL")))
        .limit(1);
      if (!elBal) continue;
      const setOff = Number(elBal.setOffDays ?? 0);
      if (setOff <= 0) continue;
      const expiry = elBal.setOffExpiryDate ? String(elBal.setOffExpiryDate).trim() : "";
      if (expiry && expiry !== today) continue;

      const currentEl = Number(elBal.balanceDays ?? 0);
      const room = Math.max(0, elCap - currentEl);
      const toCredit = Math.min(setOff, room);
      await db
        .update(employeeLeaveBalances)
        .set({
          balanceDays: currentEl + toCredit,
          setOffDays: 0,
          setOffExpiryDate: null,
          updatedAt: nowIso(),
        })
        .where(eq(employeeLeaveBalances.id, elBal.id));
      settled += 1;
      await writeAuditLogSystem({
        module: "M-01",
        action: "LeaveSetOffSettle",
        recordId: `setoff_settle:${e.id}:EL:${today}`,
        afterValue: {
          employeeId: e.id,
          setOffBefore: setOff,
          creditedToBalance: toCredit,
          lapsedOrNotAdded: setOff - toCredit,
          balanceAfter: currentEl + toCredit,
          date: today,
        },
      });
    }
  }

  if ((doElHalf || doHplHalf || doYearStartCredit) && !creditAlreadyDone) {
    for (const e of list) {
      if (doElHalf && elHalf > 0 && !(await accrualRecordExists(`leave_credit:${e.id}:EL:${today}`))) {
        const periodStart = monthDay === "01-01" ? `${year}-01-01` : `${year}-07-01`;
        const periodEnd = monthDay === "01-01" ? `${year}-06-30` : `${year}-12-31`;
        const elCreditRaw = elHalf * proRataFactorForPeriod(e.joiningDate, periodStart, periodEnd);
        const elCredit = Math.round(elCreditRaw * 100) / 100;
        if (elCredit > 0) {
          const [elBal] = await db
            .select()
            .from(employeeLeaveBalances)
            .where(and(eq(employeeLeaveBalances.employeeId, e.id), eq(employeeLeaveBalances.leaveType, "EL")))
            .limit(1);
          const currentEl = elBal ? Number(elBal.balanceDays ?? 0) : 0;
          const setOffExpiry = halfYearEndForCreditStart(monthDay, year);

          // Clear any stale set-off from prior period before new credit
          if (elBal && Number(elBal.setOffDays ?? 0) > 0) {
            const expiry = elBal.setOffExpiryDate ?? "";
            if (expiry && expiry < today) {
              await db
                .update(employeeLeaveBalances)
                .set({ setOffDays: 0, setOffExpiryDate: null, updatedAt: nowIso() })
                .where(eq(employeeLeaveBalances.id, elBal.id));
              await writeAuditLogSystem({
                module: "M-01",
                action: "LeaveSetOffLapse",
                recordId: `setoff_lapse:${e.id}:EL:${today}`,
                afterValue: { employeeId: e.id, lapsedDays: elBal.setOffDays, expiryDate: expiry },
              });
            }
          }

          if (currentEl > elSetOffThreshold) {
            if (elBal) {
              await db
                .update(employeeLeaveBalances)
                .set({ setOffDays: elCredit, setOffExpiryDate: setOffExpiry, updatedAt: nowIso() })
                .where(eq(employeeLeaveBalances.id, elBal.id));
            } else {
              await db.insert(employeeLeaveBalances).values({
                id: cryptoId(),
                employeeId: e.id,
                leaveType: "EL",
                balanceDays: currentEl,
                setOffDays: elCredit,
                setOffExpiryDate: setOffExpiry,
                updatedAt: nowIso(),
              });
            }
            credited += 1;
            await writeAuditLogSystem({
              module: "M-01",
              action: "LeaveCredit",
              recordId: `leave_credit:${e.id}:EL:${today}`,
              afterValue: {
                employeeId: e.id,
                leaveType: "EL",
                creditedDays: 0,
                setOffDays: elCredit,
                setOffExpiry,
                before: currentEl,
                after: currentEl,
                date: today,
                rule: `balance>${elSetOffThreshold}: set-off bucket`,
              },
            });
          } else {
            const room = Math.max(0, elCap - currentEl);
            const toAdd = Math.min(elCredit, room);
            if (toAdd > 0) {
              const { before, after } = await upsertBalance(e.id, "EL", toAdd);
              credited += 1;
              await writeAuditLogSystem({
                module: "M-01",
                action: "LeaveCredit",
                recordId: `leave_credit:${e.id}:EL:${today}`,
                afterValue: { employeeId: e.id, leaveType: "EL", creditedDays: toAdd, before, after, date: today },
              });
            }
          }
        }
      }

      if (doHplHalf && hplHalf > 0 && !(await accrualRecordExists(`leave_credit:${e.id}:HPL:${today}`))) {
        const periodStart = monthDay === "01-01" ? `${year}-01-01` : `${year}-07-01`;
        const periodEnd = monthDay === "01-01" ? `${year}-06-30` : `${year}-12-31`;
        const hplCredit =
          Math.round(hplHalf * proRataFactorForPeriod(e.joiningDate, periodStart, periodEnd) * 100) / 100;
        if (hplCredit > 0) {
          const { before, after } = await upsertBalance(e.id, "HPL", hplCredit);
          credited += 1;
          await writeAuditLogSystem({
            module: "M-01",
            action: "LeaveCredit",
            recordId: `leave_credit:${e.id}:HPL:${today}`,
            afterValue: {
              employeeId: e.id,
              leaveType: "HPL",
              creditedDays: hplCredit,
              before,
              after,
              date: today,
              rule: "half-year credit (1 Jan / 1 Jul)",
            },
          });
        }
      }

      if (doYearStartCredit) {
        // CL / RH / Special Holiday: credit the year's entitlement less any leave already approved for this year.
        for (const leaveType of ["CL", "RH", "SPL_H"] as const) {
          if (await accrualRecordExists(`leave_credit:${e.id}:${leaveType}:${today}`)) continue;
          const entitlement = yearlyEntitlementDays(leaveType, e, year, cfg);
          if (entitlement <= 0) continue;
          const { before, after, approvedInAdvance } = await creditYearlyLeave(e.id, leaveType, entitlement, year, cryptoId);
          credited += 1;
          await writeAuditLogSystem({
            module: "M-01",
            action: "LeaveCredit",
            recordId: `leave_credit:${e.id}:${leaveType}:${today}`,
            afterValue: {
              employeeId: e.id,
              leaveType,
              creditedDays: entitlement,
              approvedInAdvance,
              before,
              after,
              date: today,
              ...(leaveType === "CL" ? { pwd: employeeIsPwdForCl(e.category) } : {}),
              rule: "calendar-year credit (1 Jan) less leave already approved for the year; prior unused lapsed 31 Dec",
            },
          });
        }
      }
    }
  }

  if (monthDay === "11-01" && elCap > 0) {
    for (const e of list) {
      const [bal] = await db
        .select()
        .from(employeeLeaveBalances)
        .where(and(eq(employeeLeaveBalances.employeeId, e.id), eq(employeeLeaveBalances.leaveType, "EL")))
        .limit(1);
      const el = bal ? Number(bal.balanceDays ?? 0) : 0;
      if (el > elCap + 1e-9) {
        sendNotificationStub({
          kind: "leave_el_cap_warning",
          employeeId: e.id,
          empId: e.empId ?? e.id,
          name: `${e.firstName} ${e.surname}`.trim(),
          leaveType: "EL",
          balanceDays: el,
          capDays: elCap,
          date: today,
        });
        warnings += 1;
        await writeAuditLogSystem({
          module: "M-01",
          action: "LeaveCapWarning",
          recordId: `leave_cap_warning:${e.id}:EL:${today}`,
          afterValue: { employeeId: e.id, leaveType: "EL", balanceDays: el, capDays: elCap, date: today },
        });
      }
    }
  }

  if (isCloseDay(today) && !closeAlreadyDone) {
    await writeAuditLogSystem({
      module: "M-01",
      action: "LeaveAccrualRun",
      recordId: `leave_accrual_run:close:${today}`,
      afterValue: { date: today, lapsed, settled },
    });
  }
  if (isCreditDay(today) && !creditAlreadyDone) {
    await writeAuditLogSystem({
      module: "M-01",
      action: "LeaveAccrualRun",
      recordId: `leave_accrual_run:credit:${today}`,
      afterValue: { date: today, credited },
    });
  }

  return { credited, warnings, settled, lapsed };
}

async function runCloseIfMissed(ymd: string): Promise<void> {
  if (!isCloseDay(ymd) || (await accrualRecordExists(`leave_accrual_run:close:${ymd}`))) return;
  const r = await runHrLeaveAccrual(ymd);
  console.log(`Cron M-01: caught up leave close ${ymd} credited=${r.credited} settled=${r.settled} lapsed=${r.lapsed}`);
}

async function runCreditIfMissed(ymd: string): Promise<void> {
  if (!isCreditDay(ymd) || (await accrualRecordExists(`leave_accrual_run:credit:${ymd}`))) return;
  const r = await runHrLeaveAccrual(ymd);
  console.log(`Cron M-01: caught up leave credit ${ymd} credited=${r.credited} settled=${r.settled} lapsed=${r.lapsed}`);
}

/**
 * Catch up only the year-boundary run that may just have been missed.
 * A close day is settled just after midnight IST on the next day, so 31 December
 * leave can still use that day's balance.
 * Older half-years are not replayed, so a first start does not add a past July credit.
 */
export async function catchUpHrLeaveAccrual(): Promise<void> {
  const today = todayYmdIst();
  const yesterday = previousYmdIst(today);
  const dayBefore = previousYmdIst(yesterday);

  if (isCloseDay(yesterday)) {
    await runCloseIfMissed(yesterday);
  }
  // 2 January / 2 July: the previous day's credit, and the close before it, can still be recovered.
  if (isCreditDay(yesterday)) {
    await runCloseIfMissed(dayBefore);
    await runCreditIfMissed(yesterday);
  }
  if (isCreditDay(today)) {
    await runCloseIfMissed(yesterday);
    await runCreditIfMissed(today);
  }
}
