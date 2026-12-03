/**
 * FR-RCP-010 — bank account master-field change audit + delete linkage checks.
 */
import { count, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  gaplmbBankAccountChangeLog,
  gaplmbBankAccounts,
  gaplmbBankAccountRoles,
  gaplmbBankAccountVersions,
  gaplmbBankAccountYardMappingLog,
  gaplmbBankAccountYards,
  receiptDeposits,
  users,
} from "@shared/db-schema";
import type { BankAccountDetailSnapshot } from "@shared/bank-account-change";
import { db } from "./db";

function nowIso(): string {
  return new Date().toISOString();
}

type DbExecutor = Pick<typeof db, "insert" | "delete" | "update" | "select">;

export async function recordBankAccountDetailChange(
  args: {
    bankAccountId: string;
    changeReason: string;
    changeRemarks?: string | null;
    previous: BankAccountDetailSnapshot;
    next: BankAccountDetailSnapshot;
    changedBy: string | null;
  },
  executor: DbExecutor = db,
): Promise<void> {
  await executor.insert(gaplmbBankAccountChangeLog).values({
    id: nanoid(),
    bankAccountId: args.bankAccountId,
    changeReason: args.changeReason,
    changeRemarks: args.changeRemarks?.trim() || null,
    previousJson: JSON.stringify(args.previous),
    newJson: JSON.stringify(args.next),
    changedBy: args.changedBy,
    changedAt: nowIso(),
  });
}

export type BankAccountChangeHistoryRow = {
  id: string;
  bankAccountId: string;
  changeReason: string;
  changeRemarks: string | null;
  previous: BankAccountDetailSnapshot;
  updated: BankAccountDetailSnapshot;
  changedBy: string | null;
  changedByName: string | null;
  changedAt: string;
};

function parseDetailSnapshot(raw: string): BankAccountDetailSnapshot {
  try {
    const p = JSON.parse(raw) as Partial<BankAccountDetailSnapshot>;
    return {
      accountNumber: String(p.accountNumber ?? ""),
      bankName: String(p.bankName ?? ""),
      branch: String(p.branch ?? ""),
      ifscCode: String(p.ifscCode ?? ""),
    };
  } catch {
    return { accountNumber: "", bankName: "", branch: "", ifscCode: "" };
  }
}

export async function listBankAccountChangeHistory(
  bankAccountId: string,
): Promise<BankAccountChangeHistoryRow[]> {
  const rows = await db
    .select()
    .from(gaplmbBankAccountChangeLog)
    .where(eq(gaplmbBankAccountChangeLog.bankAccountId, bankAccountId))
    .orderBy(desc(gaplmbBankAccountChangeLog.changedAt));

  const userIds = Array.from(new Set(rows.map((r) => r.changedBy).filter(Boolean))) as string[];
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const userRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const u of userRows) {
      if (u.name?.trim()) nameById.set(u.id, u.name.trim());
    }
  }

  return rows.map((r) => ({
    id: r.id,
    bankAccountId: r.bankAccountId,
    changeReason: r.changeReason,
    changeRemarks: r.changeRemarks,
    previous: parseDetailSnapshot(r.previousJson),
    updated: parseDetailSnapshot(r.newJson),
    changedBy: r.changedBy,
    changedByName: r.changedBy ? (nameById.get(r.changedBy) ?? r.changedBy) : null,
    changedAt: r.changedAt,
  }));
}

export async function countBankAccountDepositLinks(bankAccountId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(receiptDeposits)
    .where(eq(receiptDeposits.bankAccountId, bankAccountId));
  return Number(row?.n ?? 0);
}

/** Map of bankAccountId → deposit count for admin list enrichment. */
export async function countBankAccountDepositLinksByIds(
  bankAccountIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (bankAccountIds.length === 0) return map;
  const rows = await db
    .select({
      bankAccountId: receiptDeposits.bankAccountId,
      n: sql<number>`count(*)::int`,
    })
    .from(receiptDeposits)
    .where(inArray(receiptDeposits.bankAccountId, bankAccountIds))
    .groupBy(receiptDeposits.bankAccountId);
  for (const r of rows) {
    map.set(r.bankAccountId, Number(r.n ?? 0));
  }
  return map;
}

export async function getBankAccountDeletionCheck(bankAccountId: string): Promise<{
  canDelete: boolean;
  isActive: boolean;
  links: { receiptDeposits: number };
}> {
  const [acct] = await db
    .select({ id: gaplmbBankAccounts.id, isActive: gaplmbBankAccounts.isActive })
    .from(gaplmbBankAccounts)
    .where(eq(gaplmbBankAccounts.id, bankAccountId))
    .limit(1);
  if (!acct) {
    return { canDelete: false, isActive: false, links: { receiptDeposits: 0 } };
  }
  const receiptDepositCount = await countBankAccountDepositLinks(bankAccountId);
  return {
    canDelete: receiptDepositCount === 0,
    isActive: Boolean(acct.isActive),
    links: { receiptDeposits: receiptDepositCount },
  };
}

/** Hard-delete master; explicitly clears child rows (safe without FK CASCADE). */
export async function deleteBankAccountIfUnlinked(bankAccountId: string): Promise<{
  ok: true;
} | { ok: false; reason: "NOT_FOUND" | "HAS_LINKS"; receiptDeposits: number }> {
  const [acct] = await db
    .select({ id: gaplmbBankAccounts.id })
    .from(gaplmbBankAccounts)
    .where(eq(gaplmbBankAccounts.id, bankAccountId))
    .limit(1);
  if (!acct) return { ok: false, reason: "NOT_FOUND", receiptDeposits: 0 };
  const n = await countBankAccountDepositLinks(bankAccountId);
  if (n > 0) return { ok: false, reason: "HAS_LINKS", receiptDeposits: n };

  try {
    await db.transaction(async (tx) => {
      const [still] = await tx
        .select({ n: count() })
        .from(receiptDeposits)
        .where(eq(receiptDeposits.bankAccountId, bankAccountId));
      const linked = Number(still?.n ?? 0);
      if (linked > 0) {
        const err = new Error("HAS_LINKS") as Error & { receiptDeposits: number };
        err.receiptDeposits = linked;
        throw err;
      }
      await tx.delete(gaplmbBankAccountYards).where(eq(gaplmbBankAccountYards.bankAccountId, bankAccountId));
      await tx.delete(gaplmbBankAccountRoles).where(eq(gaplmbBankAccountRoles.bankAccountId, bankAccountId));
      await tx
        .delete(gaplmbBankAccountVersions)
        .where(eq(gaplmbBankAccountVersions.bankAccountId, bankAccountId));
      await tx
        .delete(gaplmbBankAccountYardMappingLog)
        .where(eq(gaplmbBankAccountYardMappingLog.bankAccountId, bankAccountId));
      await tx
        .delete(gaplmbBankAccountChangeLog)
        .where(eq(gaplmbBankAccountChangeLog.bankAccountId, bankAccountId));
      await tx.delete(gaplmbBankAccounts).where(eq(gaplmbBankAccounts.id, bankAccountId));
    });
  } catch (e) {
    if (e instanceof Error && e.message === "HAS_LINKS") {
      return {
        ok: false,
        reason: "HAS_LINKS",
        receiptDeposits: Number((e as Error & { receiptDeposits?: number }).receiptDeposits ?? 0),
      };
    }
    throw e;
  }

  return { ok: true };
}
