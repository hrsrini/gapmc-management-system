/**
 * Location-Based Login — resolve Primary + Additional Charge locations and Active Login session.
 */
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "./db";
import { employees, yards } from "@shared/db-schema";
import {
  parseAdditionalChargeHoldings,
  type AdditionalChargeHolding,
} from "@shared/hr-additional-charge-locations";

export type LoginLocationAssignment = "Primary" | "Additional";

export type LoginLocationOption = {
  id: string;
  name: string;
  code: string;
  type: string;
  assignment: LoginLocationAssignment;
  section?: string | null;
};

function todayYmdIst(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function holdingIsValidToday(h: AdditionalChargeHolding, today: string): boolean {
  const from = String(h.from ?? "").trim();
  if (!from) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return true;
  return from <= today;
}

const activeYardCond = or(eq(yards.isActive, true), isNull(yards.isActive));

/** Locations the user may select as Active Login (Primary + valid Additional Charges). */
export async function resolveLoginLocationOptions(args: {
  employeeId: string;
  /** Fallback when employee yards empty — user_yards ids. */
  fallbackYardIds?: string[];
}): Promise<LoginLocationOption[]> {
  const [emp] = await db
    .select({
      yardId: employees.yardId,
      locationPosted: employees.locationPosted,
    })
    .from(employees)
    .where(eq(employees.id, args.employeeId))
    .limit(1);

  const primaryId = String(emp?.yardId ?? "").trim();
  const holdings = parseAdditionalChargeHoldings(emp?.locationPosted, primaryId);
  const today = todayYmdIst();
  const validAdditional = holdings.filter((h) => holdingIsValidToday(h, today));

  const idOrder: string[] = [];
  const assignmentById = new Map<string, LoginLocationAssignment>();
  const sectionById = new Map<string, string | null>();

  if (primaryId) {
    idOrder.push(primaryId);
    assignmentById.set(primaryId, "Primary");
  }
  for (const h of validAdditional) {
    if (!h.yardId || assignmentById.has(h.yardId)) continue;
    idOrder.push(h.yardId);
    assignmentById.set(h.yardId, "Additional");
    if (h.section) sectionById.set(h.yardId, h.section);
  }

  // Fallback: user_yards when employee master has no primary (legacy)
  if (idOrder.length === 0 && args.fallbackYardIds?.length) {
    for (const id of args.fallbackYardIds) {
      const t = String(id ?? "").trim();
      if (!t || assignmentById.has(t)) continue;
      idOrder.push(t);
      assignmentById.set(t, "Primary");
    }
  }

  if (idOrder.length === 0) return [];

  const rows = await db
    .select({
      id: yards.id,
      name: yards.name,
      code: yards.code,
      type: yards.type,
      isActive: yards.isActive,
    })
    .from(yards)
    .where(and(inArray(yards.id, idOrder), activeYardCond));

  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: LoginLocationOption[] = [];
  for (const id of idOrder) {
    const r = byId.get(id);
    if (!r) continue;
    out.push({
      id: r.id,
      name: String(r.name ?? ""),
      code: String(r.code ?? ""),
      type: String(r.type ?? "Yard"),
      assignment: assignmentById.get(id) ?? "Primary",
      section: sectionById.get(id) ?? null,
    });
  }
  return out;
}

export async function listAllActiveYards(): Promise<{ id: string; name: string; code: string; type: string }[]> {
  return db
    .select({
      id: yards.id,
      name: yards.name,
      code: yards.code,
      type: yards.type,
    })
    .from(yards)
    .where(activeYardCond)
    .orderBy(yards.name);
}

export async function getYardType(yardId: string): Promise<string | null> {
  const [row] = await db
    .select({ type: yards.type })
    .from(yards)
    .where(eq(yards.id, yardId))
    .limit(1);
  return row ? String(row.type ?? "") : null;
}
