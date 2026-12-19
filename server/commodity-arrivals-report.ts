/**
 * Commodity arrivals and price trend report.
 * Counts Finalized/Approved arrivals that carry a receipt price.
 * Case E transit and Case F outward permits are not arrivals.
 */
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { db } from "./db";
import {
  checkPostInward,
  checkPostInwardCommodities,
  commodities,
  marketTransactionCommodities,
  marketTransactions,
  purchaseTransactions,
  yards,
} from "@shared/db-schema";
import {
  COMMODITY_REPORT_MIN_DATE,
  buildReportPeriods,
  commodityReportBasis,
  daysInclusive,
  locationSelectionLabel,
  previousEqualRange,
  type CommodityLocationGroup,
  type CommodityLocationMode,
  type CommodityReportLocation,
  type CommodityReportPeriod,
  type CommodityReportResult,
  type CommodityReportRow,
  type ReportPeriodSlice,
} from "@shared/commodity-arrivals-report";
import { todayYmdIst } from "@shared/premises-allocation";

export type CommodityReportQuery = {
  from: string;
  to: string;
  period: CommodityReportPeriod;
  locationMode: CommodityLocationMode;
  locationId: string | null;
  includeYards: boolean;
  includeHeadOffice: boolean;
  includeCheckPosts: boolean;
  scopedLocationIds: string[] | null;
};

type ArrivalLine = {
  locationId: string;
  date: string;
  commodityId: string;
  qty: number;
  price: number;
  value: number;
};

const EXCLUDED_CASES = ["E", "F"];

function groupOf(type: string): CommodityLocationGroup | null {
  if (type === "Yard" || type === "HO" || type === "CheckPost") return type;
  return null;
}

function weightFactor(unit: string): number | null {
  const key = unit.trim().toLowerCase();
  if (key === "kilogram" || key === "kg" || key === "kgs") return 100;
  if (key === "quintal" || key === "qtl" || key === "quintals") return 1;
  if (key === "ton" || key === "tonne" || key === "tons" || key === "tonnes") return 0.1;
  return null;
}

function toReportQty(quantity: number, unit: string): number {
  const factor = weightFactor(unit);
  return factor == null ? quantity : quantity / factor;
}

function toReportPrice(rate: number, unit: string): number {
  const factor = weightFactor(unit);
  return factor == null ? rate : rate * factor;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pctChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return round1(((current - previous) / previous) * 100);
}

export async function listScopedReportLocations(scopedLocationIds: string[] | null): Promise<CommodityReportLocation[]> {
  const rows = await db.select().from(yards).orderBy(yards.name);
  return rows
    .filter((row) => {
      const group = groupOf(String(row.type ?? ""));
      if (!group) return false;
      if (row.isActive === false) return false;
      if (scopedLocationIds && scopedLocationIds.length > 0 && !scopedLocationIds.includes(row.id)) return false;
      return true;
    })
    .map((row) => ({
      id: row.id,
      name: row.name,
      code: row.code,
      type: groupOf(String(row.type))!,
    }));
}

function selectedLocations(query: CommodityReportQuery, locations: CommodityReportLocation[]): CommodityReportLocation[] {
  if (query.locationMode === "single") {
    return locations.filter((loc) => loc.id === query.locationId);
  }
  return locations.filter((loc) => {
    if (loc.type === "Yard") return query.includeYards;
    if (loc.type === "HO") return query.includeHeadOffice;
    return query.includeCheckPosts;
  });
}

async function loadArrivalLines(locationIds: string[], from: string, to: string): Promise<ArrivalLine[]> {
  if (locationIds.length === 0) return [];
  const lines: ArrivalLine[] = [];

  const wizard = await db
    .select({
      locationId: marketTransactions.entryLocationId,
      date: marketTransactions.transactionDate,
      caseType: marketTransactions.caseType,
      commodityId: marketTransactionCommodities.commodityId,
      quantity: marketTransactionCommodities.quantity,
      unit: marketTransactionCommodities.unit,
      rate: marketTransactionCommodities.ratePerUnit,
      value: marketTransactionCommodities.commodityValue,
    })
    .from(marketTransactionCommodities)
    .innerJoin(marketTransactions, eq(marketTransactionCommodities.transactionId, marketTransactions.id))
    .where(
      and(
        eq(marketTransactions.status, "Finalized"),
        gte(marketTransactions.transactionDate, from),
        lte(marketTransactions.transactionDate, to),
        inArray(marketTransactions.entryLocationId, locationIds),
      ),
    );

  for (const row of wizard) {
    if (EXCLUDED_CASES.includes(String(row.caseType))) continue;
    const rate = Number(row.rate ?? 0);
    const qty = Number(row.quantity ?? 0);
    if (!(rate > 0) || !(qty > 0)) continue;
    const unit = String(row.unit ?? "");
    lines.push({
      locationId: String(row.locationId),
      date: String(row.date),
      commodityId: String(row.commodityId),
      qty: toReportQty(qty, unit),
      price: toReportPrice(rate, unit),
      value: Number(row.value ?? qty * rate) || qty * rate,
    });
  }

  const purchases = await db
    .select({
      locationId: purchaseTransactions.yardId,
      date: purchaseTransactions.transactionDate,
      commodityId: purchaseTransactions.commodityId,
      quantity: purchaseTransactions.quantity,
      unit: purchaseTransactions.unit,
      rate: purchaseTransactions.ratePerUnit,
      value: purchaseTransactions.declaredValue,
      entryKind: purchaseTransactions.entryKind,
    })
    .from(purchaseTransactions)
    .where(
      and(
        eq(purchaseTransactions.status, "Approved"),
        gte(purchaseTransactions.transactionDate, from),
        lte(purchaseTransactions.transactionDate, to),
        inArray(purchaseTransactions.yardId, locationIds),
      ),
    );

  for (const row of purchases) {
    if (String(row.entryKind ?? "Original") === "Adjustment") continue;
    const qty = Number(row.quantity ?? 0);
    const value = Number(row.value ?? 0);
    const rate = row.rate != null && Number(row.rate) > 0 ? Number(row.rate) : qty > 0 && value > 0 ? value / qty : 0;
    if (!(rate > 0) || !(qty > 0)) continue;
    const unit = String(row.unit ?? "");
    lines.push({
      locationId: String(row.locationId),
      date: String(row.date),
      commodityId: String(row.commodityId),
      qty: toReportQty(qty, unit),
      price: toReportPrice(rate, unit),
      value: value > 0 ? value : qty * rate,
    });
  }

  const inward = await db
    .select({
      locationId: checkPostInward.checkPostId,
      date: checkPostInward.entryDate,
      transactionType: checkPostInward.transactionType,
      commodityId: checkPostInwardCommodities.commodityId,
      quantity: checkPostInwardCommodities.quantity,
      unit: checkPostInwardCommodities.unit,
      value: checkPostInwardCommodities.value,
    })
    .from(checkPostInwardCommodities)
    .innerJoin(checkPostInward, eq(checkPostInwardCommodities.inwardId, checkPostInward.id))
    .where(
      and(
        eq(checkPostInward.status, "Verified"),
        gte(checkPostInward.entryDate, from),
        lte(checkPostInward.entryDate, to),
        inArray(checkPostInward.checkPostId, locationIds),
        ne(checkPostInward.transactionType, "Passway/Transit"),
      ),
    );

  for (const row of inward) {
    const qty = Number(row.quantity ?? 0);
    const value = Number(row.value ?? 0);
    if (!(qty > 0) || !(value > 0)) continue;
    const unit = String(row.unit ?? "");
    const rate = value / qty;
    lines.push({
      locationId: String(row.locationId),
      date: String(row.date),
      commodityId: String(row.commodityId),
      qty: toReportQty(qty, unit),
      price: toReportPrice(rate, unit),
      value,
    });
  }

  return lines;
}

function modalPrice(lines: ArrivalLine[]): number | null {
  if (lines.length === 0) return null;
  const freq = new Map<string, { price: number; count: number; qty: number }>();
  for (const line of lines) {
    const key = line.price.toFixed(4);
    const cur = freq.get(key) ?? { price: line.price, count: 0, qty: 0 };
    cur.count += 1;
    cur.qty += line.qty;
    freq.set(key, cur);
  }
  let best: { price: number; count: number; qty: number } | null = null;
  for (const item of Array.from(freq.values())) {
    if (
      !best ||
      item.count > best.count ||
      (item.count === best.count && item.qty > best.qty) ||
      (item.count === best.count && item.qty === best.qty && item.price < best.price)
    ) {
      best = item;
    }
  }
  return best ? best.price : null;
}

type Agg = {
  qty: number;
  value: number;
  min: number | null;
  max: number | null;
  modalAvg: number | null;
  arrivalDays: number;
};

function aggregate(lines: ArrivalLine[]): Agg {
  if (lines.length === 0) {
    return { qty: 0, value: 0, min: null, max: null, modalAvg: null, arrivalDays: 0 };
  }
  let qty = 0;
  let value = 0;
  let min = lines[0]!.price;
  let max = lines[0]!.price;
  const byDay = new Map<string, ArrivalLine[]>();
  for (const line of lines) {
    qty += line.qty;
    value += line.value;
    if (line.price < min) min = line.price;
    if (line.price > max) max = line.price;
    const day = byDay.get(line.date) ?? [];
    day.push(line);
    byDay.set(line.date, day);
  }
  let weighted = 0;
  let weight = 0;
  for (const dayLines of Array.from(byDay.values())) {
    const modal = modalPrice(dayLines);
    if (modal == null) continue;
    const dayQty = dayLines.reduce((sum, line) => sum + line.qty, 0);
    weighted += modal * dayQty;
    weight += dayQty;
  }
  return {
    qty: round1(qty),
    value: Math.round(value),
    min: Math.round(min),
    max: Math.round(max),
    modalAvg: weight > 0 ? round2(weighted / weight) : null,
    arrivalDays: byDay.size,
  };
}

function linesIn(lines: ArrivalLine[], from: string, to: string, commodityId?: string): ArrivalLine[] {
  return lines.filter(
    (line) => line.date >= from && line.date <= to && (commodityId == null || line.commodityId === commodityId),
  );
}

function buildRow(args: {
  slice: ReportPeriodSlice | null;
  locationLabel: string;
  commodityId: string;
  commodityName: string;
  agg: Agg;
  periodDays: number;
  modalChangePct: number | null;
  qtyChangePct: number | null;
}): CommodityReportRow {
  return {
    periodKey: args.slice?.key ?? "summary",
    periodLabel: args.slice?.label ?? "",
    periodStart: args.slice?.start ?? "",
    periodEnd: args.slice?.end ?? "",
    part: args.slice?.part ?? false,
    locationLabel: args.locationLabel,
    commodityId: args.commodityId,
    commodityName: args.commodityName,
    qtyQtl: args.agg.qty,
    valueInr: args.agg.value,
    minPrice: args.agg.min,
    maxPrice: args.agg.max,
    modalAvg: args.agg.modalAvg,
    arrivalDays: args.agg.arrivalDays,
    periodDays: args.periodDays,
    modalChangePct: args.modalChangePct,
    qtyChangePct: args.qtyChangePct,
  };
}

function dailyAvg(qty: number, days: number): number | null {
  if (days <= 0) return null;
  return qty / days;
}

export async function buildCommodityArrivalsReport(query: CommodityReportQuery): Promise<CommodityReportResult> {
  const locations = await listScopedReportLocations(query.scopedLocationIds);
  const chosen = selectedLocations(query, locations);
  const availableGroups = Array.from(new Set(locations.map((loc) => loc.type)));
  const locationName = chosen.length === 1 ? chosen[0]!.name : null;
  const locationLabel = locationSelectionLabel({
    mode: query.locationMode,
    locationName,
    includeYards: query.includeYards,
    includeHeadOffice: query.includeHeadOffice,
    includeCheckPosts: query.includeCheckPosts,
    availableGroups,
  });

  const periods = buildReportPeriods(query.period, query.from, query.to);
  const compareFrom =
    query.period === "DateRange" ? previousEqualRange(query.from, query.to).from : periods[0]?.countFrom ?? query.from;
  const lines = await loadArrivalLines(
    chosen.map((loc) => loc.id),
    compareFrom < query.from ? compareFrom : query.from,
    query.to,
  );
  const inRange = linesIn(lines, query.from, query.to);
  const commodityIds = Array.from(new Set(inRange.map((line) => line.commodityId)));
  const commodityRows =
    commodityIds.length === 0
      ? []
      : await db.select({ id: commodities.id, name: commodities.name }).from(commodities).where(inArray(commodities.id, commodityIds));
  const commodityName = new Map(commodityRows.map((row) => [row.id, row.name]));

  const summaryDays = daysInclusive(query.from, query.to);
  const summaryRows: CommodityReportRow[] = [];
  const periodRows: CommodityReportRow[] = [];

  const lastPeriod = periods[periods.length - 1];
  const prevPeriod = periods.length >= 2 ? periods[periods.length - 2] : null;
  const previousRange = previousEqualRange(query.from, query.to);

  for (const commodityId of commodityIds.sort((a, b) =>
    (commodityName.get(a) ?? a).localeCompare(commodityName.get(b) ?? b),
  )) {
    const name = commodityName.get(commodityId) ?? commodityId;
    const summaryAgg = aggregate(linesIn(inRange, query.from, query.to, commodityId));
    let modalChange: number | null = null;
    let qtyChange: number | null = null;
    if (query.period === "DateRange") {
      const prevAgg = aggregate(linesIn(lines, previousRange.from, previousRange.to, commodityId));
      if (summaryAgg.arrivalDays > 0 && prevAgg.arrivalDays > 0) {
        modalChange = pctChange(summaryAgg.modalAvg, prevAgg.modalAvg);
        qtyChange = pctChange(
          dailyAvg(summaryAgg.qty, summaryDays),
          dailyAvg(prevAgg.qty, daysInclusive(previousRange.from, previousRange.to)),
        );
      }
    } else if (lastPeriod && prevPeriod) {
      const lastAgg = aggregate(linesIn(lines, lastPeriod.countFrom, lastPeriod.countTo, commodityId));
      const prevAgg = aggregate(linesIn(lines, prevPeriod.countFrom, prevPeriod.countTo, commodityId));
      if (lastAgg.arrivalDays > 0 && prevAgg.arrivalDays > 0) {
        modalChange = pctChange(lastAgg.modalAvg, prevAgg.modalAvg);
        qtyChange = pctChange(dailyAvg(lastAgg.qty, lastPeriod.days), dailyAvg(prevAgg.qty, prevPeriod.days));
      }
    }
    if (summaryAgg.arrivalDays > 0) {
      summaryRows.push(
        buildRow({
          slice: null,
          locationLabel,
          commodityId,
          commodityName: name,
          agg: summaryAgg,
          periodDays: summaryDays,
          modalChangePct: modalChange,
          qtyChangePct: qtyChange,
        }),
      );
    }

    let previousPeriodAgg: Agg | null = null;
    let previousPeriodDays = 0;
    for (const slice of periods) {
      const agg = aggregate(linesIn(lines, slice.countFrom, slice.countTo, commodityId));
      const canCompare = previousPeriodAgg != null && agg.arrivalDays > 0 && previousPeriodAgg.arrivalDays > 0;
      const modalChangePct = canCompare ? pctChange(agg.modalAvg, previousPeriodAgg!.modalAvg) : null;
      const qtyChangePct = canCompare
        ? pctChange(dailyAvg(agg.qty, slice.days), dailyAvg(previousPeriodAgg!.qty, previousPeriodDays))
        : null;
      periodRows.push(
        buildRow({
          slice,
          locationLabel,
          commodityId,
          commodityName: name,
          agg,
          periodDays: slice.days,
          modalChangePct,
          qtyChangePct,
        }),
      );
      previousPeriodAgg = agg;
      previousPeriodDays = slice.days;
    }
  }

  const arrivalDates = new Set(inRange.map((line) => line.date));
  return {
    from: query.from,
    to: query.to,
    period: query.period,
    locationMode: query.locationMode,
    locationId: query.locationMode === "single" ? query.locationId : null,
    includeYards: query.includeYards,
    includeHeadOffice: query.includeHeadOffice,
    includeCheckPosts: query.includeCheckPosts,
    locationLabel,
    periodCount: periods.length,
    locations,
    summaryRows,
    periodRows,
    totals: {
      qtyQtl: round1(summaryRows.reduce((sum, row) => sum + row.qtyQtl, 0)),
      valueInr: summaryRows.reduce((sum, row) => sum + row.valueInr, 0),
      locationsIncluded: chosen.length,
      daysWithArrivals: arrivalDates.size,
    },
    basis: commodityReportBasis(),
  };
}

export function applyReportSearchAndSort(
  rows: CommodityReportRow[],
  view: "summary" | "period",
  q: string,
  sortKey: string,
  sortDir: "asc" | "desc",
): CommodityReportRow[] {
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((row) =>
        [row.locationLabel, row.commodityName, row.periodLabel].some((value) => value.toLowerCase().includes(needle)),
      )
    : rows.slice();
  const key = sortKey || (view === "period" ? "periodStart" : "commodityName");
  const dir = sortDir === "desc" ? -1 : 1;
  filtered.sort((a, b) => {
    const av = sortValue(a, key);
    const bv = sortValue(b, key);
    if (av == null && bv == null) return a.commodityName.localeCompare(b.commodityName);
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "number" && typeof bv === "number") {
      if (av !== bv) return (av - bv) * dir;
    } else {
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp * dir;
    }
    if (view === "period" && a.periodStart !== b.periodStart) return a.periodStart.localeCompare(b.periodStart);
    return a.commodityName.localeCompare(b.commodityName);
  });
  return filtered;
}

function sortValue(row: CommodityReportRow, key: string): string | number | null {
  switch (key) {
    case "periodLabel":
    case "periodStart":
      return row.periodStart || row.periodLabel;
    case "locationLabel":
      return row.locationLabel;
    case "commodityName":
      return row.commodityName;
    case "qtyQtl":
      return row.qtyQtl;
    case "valueInr":
      return row.valueInr;
    case "minPrice":
      return row.minPrice;
    case "maxPrice":
      return row.maxPrice;
    case "modalAvg":
      return row.modalAvg;
    case "arrivalDays":
      return row.arrivalDays;
    case "modalChangePct":
      return row.modalChangePct;
    case "qtyChangePct":
      return row.qtyChangePct;
    default:
      return row.commodityName;
  }
}

export function parseCommodityReportQuery(
  raw: Record<string, unknown>,
  scopedLocationIds: string[] | null,
): { ok: true; query: CommodityReportQuery } | { ok: false; message: string } {
  const from = String(raw.from ?? "").trim();
  const to = String(raw.to ?? "").trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(from) || !iso.test(to)) return { ok: false, message: "from and to must be YYYY-MM-DD" };
  if (to < from) return { ok: false, message: "The From date must be on or before the To date." };
  const today = todayYmdIst();
  if (from < COMMODITY_REPORT_MIN_DATE || to < COMMODITY_REPORT_MIN_DATE || from > today || to > today) {
    return { ok: false, message: "Dates must be from 01-01-2026 to today." };
  }
  const periodRaw = String(raw.period ?? "Weekly").trim();
  const period: CommodityReportPeriod =
    periodRaw === "Fortnightly" || periodRaw === "Monthly" || periodRaw === "DateRange" || periodRaw === "Weekly"
      ? periodRaw
      : "Weekly";
  const locationMode: CommodityLocationMode = String(raw.locationMode ?? "combined") === "single" ? "single" : "combined";
  const locationId = String(raw.locationId ?? "").trim() || null;
  const flag = (value: unknown, fallback: boolean) => {
    if (value == null || value === "") return fallback;
    const text = String(value).trim().toLowerCase();
    if (text === "0" || text === "false" || text === "no") return false;
    if (text === "1" || text === "true" || text === "yes") return true;
    return fallback;
  };
  const includeYards = flag(raw.includeYards, true);
  const includeHeadOffice = flag(raw.includeHeadOffice, true);
  const includeCheckPosts = flag(raw.includeCheckPosts, true);
  if (locationMode === "combined" && !includeYards && !includeHeadOffice && !includeCheckPosts) {
    return { ok: false, message: "Select at least one location type to include." };
  }
  if (locationMode === "single" && !locationId) return { ok: false, message: "Select a location." };
  if (locationMode === "single" && locationId && scopedLocationIds && scopedLocationIds.length > 0 && !scopedLocationIds.includes(locationId)) {
    return { ok: false, message: "You do not have access to this location." };
  }
  return {
    ok: true,
    query: {
      from,
      to,
      period,
      locationMode,
      locationId,
      includeYards,
      includeHeadOffice,
      includeCheckPosts,
      scopedLocationIds,
    },
  };
}
