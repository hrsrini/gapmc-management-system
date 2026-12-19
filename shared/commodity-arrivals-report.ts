/** Commodity arrivals and price trend report — shared period, label, and format rules. */

export const COMMODITY_REPORT_MIN_DATE = "2026-01-01";

export type CommodityReportPeriod = "Weekly" | "Fortnightly" | "Monthly" | "DateRange";
export type CommodityLocationMode = "combined" | "single";
export type CommodityLocationGroup = "Yard" | "HO" | "CheckPost";

export type CommodityReportLocation = {
  id: string;
  name: string;
  code: string;
  type: CommodityLocationGroup;
};

export type CommodityReportRow = {
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  part: boolean;
  locationLabel: string;
  commodityId: string;
  commodityName: string;
  qtyQtl: number;
  valueInr: number;
  minPrice: number | null;
  maxPrice: number | null;
  modalAvg: number | null;
  arrivalDays: number;
  periodDays: number;
  modalChangePct: number | null;
  qtyChangePct: number | null;
};

export type CommodityReportTotals = {
  qtyQtl: number;
  valueInr: number;
  locationsIncluded: number;
  daysWithArrivals: number;
};

export type CommodityReportResult = {
  from: string;
  to: string;
  period: CommodityReportPeriod;
  locationMode: CommodityLocationMode;
  locationId: string | null;
  includeYards: boolean;
  includeHeadOffice: boolean;
  includeCheckPosts: boolean;
  locationLabel: string;
  periodCount: number;
  locations: CommodityReportLocation[];
  summaryRows: CommodityReportRow[];
  periodRows: CommodityReportRow[];
  totals: CommodityReportTotals;
  basis: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function parseYmdUtc(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

export function formatYmdUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysYmd(value: string, days: number): string {
  const date = parseYmdUtc(value);
  date.setUTCDate(date.getUTCDate() + days);
  return formatYmdUtc(date);
}

export function daysInclusive(from: string, to: string): number {
  if (to < from) return 0;
  return Math.round((parseYmdUtc(to).getTime() - parseYmdUtc(from).getTime()) / 86400000) + 1;
}

export function formatDmy(value: string): string {
  if (!isIsoDate(value)) return value;
  const [y, m, d] = value.split("-");
  return `${d}-${m}-${y}`;
}

export function mondayOnOrBefore(value: string): string {
  const day = parseYmdUtc(value).getUTCDay();
  return addDaysYmd(value, -((day + 6) % 7));
}

export function monthStart(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

export function monthEnd(value: string): string {
  const date = parseYmdUtc(monthStart(value));
  date.setUTCMonth(date.getUTCMonth() + 1);
  date.setUTCDate(0);
  return formatYmdUtc(date);
}

export function fortnightStart(value: string): string {
  const day = Number(value.slice(8, 10));
  return `${value.slice(0, 8)}${day <= 15 ? "01" : "16"}`;
}

export function fortnightEnd(start: string): string {
  return start.endsWith("-01") ? `${start.slice(0, 8)}15` : monthEnd(start);
}

export type ReportPeriodSlice = {
  key: string;
  label: string;
  start: string;
  end: string;
  countFrom: string;
  countTo: string;
  part: boolean;
  days: number;
};

function clipSlice(start: string, end: string, from: string, to: string, label: string): ReportPeriodSlice | null {
  const countFrom = start < from ? from : start;
  const countTo = end > to ? to : end;
  if (countTo < countFrom) return null;
  const part = countFrom !== start || countTo !== end;
  return {
    key: `${start}:${end}`,
    label: part ? `${label} (part)` : label,
    start,
    end,
    countFrom,
    countTo,
    part,
    days: daysInclusive(countFrom, countTo),
  };
}

function monthLabel(value: string): string {
  const month = MONTHS[Number(value.slice(5, 7)) - 1] ?? value.slice(5, 7);
  return `${month} ${value.slice(0, 4)}`;
}

export function buildReportPeriods(
  period: CommodityReportPeriod,
  from: string,
  to: string,
): ReportPeriodSlice[] {
  const slices: ReportPeriodSlice[] = [];
  const split: CommodityReportPeriod =
    period === "DateRange" ? (daysInclusive(from, to) <= 120 ? "Weekly" : "Monthly") : period;

  if (split === "Weekly") {
    let start = mondayOnOrBefore(from);
    while (start <= to) {
      const end = addDaysYmd(start, 6);
      const slice = clipSlice(start, end, from, to, `${formatDmy(start)} to ${formatDmy(end)}`);
      if (slice) slices.push(slice);
      start = addDaysYmd(start, 7);
    }
    return slices;
  }

  if (split === "Fortnightly") {
    let start = fortnightStart(from);
    while (start <= to) {
      const end = fortnightEnd(start);
      const ordinal = start.endsWith("-01") ? "1st" : "2nd";
      const range = start.endsWith("-01") ? "1–15" : `16–${end.slice(8, 10)}`;
      const slice = clipSlice(start, end, from, to, `${ordinal} fortnight ${monthLabel(start)} (${range})`);
      if (slice) slices.push(slice);
      start = start.endsWith("-01") ? `${start.slice(0, 8)}16` : addDaysYmd(monthEnd(start), 1);
    }
    return slices;
  }

  let start = monthStart(from);
  while (start <= to) {
    const end = monthEnd(start);
    const slice = clipSlice(start, end, from, to, monthLabel(start));
    if (slice) slices.push(slice);
    start = addDaysYmd(end, 1);
  }
  return slices;
}

export function previousEqualRange(from: string, to: string): { from: string; to: string } {
  const days = daysInclusive(from, to);
  const prevTo = addDaysYmd(from, -1);
  return { from: addDaysYmd(prevTo, -(days - 1)), to: prevTo };
}

export function commodityReportBasis(): string {
  return (
    "This report counts only Approved commodity arrival transactions that carry a receipt price. " +
    "Transactions with no receipt price, and vehicles that only pass through the state, are left out of every figure. " +
    "Quantity is shown in quintals after converting kilograms (100 kg = 1 Qtl); liters and numbers stay in the recorded unit. " +
    "Value is the sum of quantity × receipt price. Minimum and maximum are the lowest and highest receipt prices, shown per quintal for weight units. " +
    "Modal average is the quantity-weighted average of the daily modal prices on days with arrivals. " +
    "Arrival days are the days with at least one counted arrival, out of the days counted in the period. " +
    "A period cut by the From or To date is marked (part), and only the days inside those dates are counted."
  );
}

export function formatIndianNumber(value: number, fractionDigits: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatChangePct(value: number | null, signed: boolean): string {
  if (value == null || !Number.isFinite(value)) return "";
  const abs = Math.abs(value).toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (!signed) return `${abs}%`;
  if (value > 0) return `+${abs}%`;
  if (value < 0) return `-${abs}%`;
  return `${abs}%`;
}

export function locationSelectionLabel(args: {
  mode: CommodityLocationMode;
  locationName?: string | null;
  includeYards: boolean;
  includeHeadOffice: boolean;
  includeCheckPosts: boolean;
  availableGroups: CommodityLocationGroup[];
}): string {
  if (args.mode === "single") return args.locationName?.trim() || "Single location";
  const order: CommodityLocationGroup[] = ["Yard", "HO", "CheckPost"];
  const available = order.filter((group) => args.availableGroups.includes(group));
  const groups = available.filter((group) => {
    if (group === "Yard") return args.includeYards;
    if (group === "HO") return args.includeHeadOffice;
    return args.includeCheckPosts;
  });
  if (groups.length > 0 && groups.length === available.length) return "All locations";
  const names = groups.map((group) => (group === "Yard" ? "Yards" : group === "HO" ? "Head Office" : "Check posts"));
  return names.join(" + ") || "All locations";
}

export function reportFileStem(locationLabel: string, period: CommodityReportPeriod, from: string, to: string): string {
  const location = locationLabel.replace(/[^A-Za-z0-9]+/g, "") || "Locations";
  const periodName = period === "DateRange" ? "DateRange" : period;
  return `Commodity_Arrivals_${location}${periodName}_${from}to${to}`;
}
