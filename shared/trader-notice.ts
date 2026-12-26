/** Trader licence Renewal Notice and Late Renewal Notice — Market Year rules. */

export type TraderNoticeType = "RENEWAL" | "LATE_RENEWAL";

export const TRADER_NOTICE_PLACEHOLDERS = [
  "TRADER_NAME",
  "FIRM_NAME",
  "TRADER_ADDRESS",
  "CONTACT_NUMBER",
  "LOCATION",
  "LICENSE_NO",
  "LICENSE_CLASS",
  "TRADER_STATUS",
  "EMAIL_ADDRESS",
  "CURRENT_MARKET_YEAR",
  "RENEWAL_MARKET_YEAR",
  "NOTICE_DATE",
  "START_DATE",
  "LAST_DATE",
  "DUES_UPTO",
  "LATE_MONTH",
  "LATE_FEE_DATE_1",
  "LATE_FEE_DATE_2",
  "LATE_END_DATE",
  "NOTICE_YEAR",
  "SECRETARY_NAME",
  "SECRETARY_SIGNATURE",
] as const;

export type TraderNoticePlaceholder = (typeof TRADER_NOTICE_PLACEHOLDERS)[number];

export const RENEWAL_MANDATORY_PLACEHOLDERS: TraderNoticePlaceholder[] = [
  "TRADER_NAME",
  "TRADER_ADDRESS",
  "LICENSE_NO",
  "LICENSE_CLASS",
  "CURRENT_MARKET_YEAR",
  "RENEWAL_MARKET_YEAR",
  "NOTICE_DATE",
  "START_DATE",
  "LAST_DATE",
  "DUES_UPTO",
  "LATE_MONTH",
  "LATE_FEE_DATE_1",
  "LATE_FEE_DATE_2",
  "LATE_END_DATE",
];

export const LATE_RENEWAL_MANDATORY_PLACEHOLDERS: TraderNoticePlaceholder[] = [
  "TRADER_NAME",
  "TRADER_ADDRESS",
  "LICENSE_NO",
  "LICENSE_CLASS",
  "RENEWAL_MARKET_YEAR",
  "NOTICE_DATE",
  "NOTICE_YEAR",
  "LATE_MONTH",
  "LATE_FEE_DATE_1",
  "LATE_FEE_DATE_2",
  "LATE_END_DATE",
];

export interface MarketYearInfo {
  currentMarketYear: string;
  renewalMarketYear: string;
  currentStart: string;
  currentEnd: string;
  renewalStart: string;
  renewalEnd: string;
  februaryCutoff: string;
}

export interface TraderNoticeBatchDates {
  noticeDate: string;
  startDate: string;
  lastDate: string;
  duesUpto: string;
  lateMonth: string;
  lateFeeDate1: string;
  lateFeeDate2: string;
  lateEndDate: string;
  noticeYear: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function istTodayYmd(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function istMonth(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", month: "numeric" }).format(now),
  );
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function marketYearLabel(startYear: number): string {
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

function lastDayOfFebruary(year: number): string {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}-02-${leap ? "29" : "28"}`;
}

/** Market Year containing the given calendar date (1 April to 31 March). */
export function marketYearForDate(ymd: string): MarketYearInfo {
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const renewalStartYear = startYear + 1;
  return {
    currentMarketYear: marketYearLabel(startYear),
    renewalMarketYear: marketYearLabel(renewalStartYear),
    currentStart: `${startYear}-04-01`,
    currentEnd: `${startYear + 1}-03-31`,
    renewalStart: `${renewalStartYear}-04-01`,
    renewalEnd: `${renewalStartYear + 1}-03-31`,
    februaryCutoff: lastDayOfFebruary(startYear + 1),
  };
}

export function formatNoticeDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function defaultBatchDates(ymd: string): TraderNoticeBatchDates {
  const my = marketYearForDate(ymd);
  const renewalStartYear = Number(my.renewalStart.slice(0, 4));
  const febYear = Number(my.februaryCutoff.slice(0, 4));
  return {
    noticeDate: ymd,
    startDate: `${febYear}-02-01`,
    lastDate: my.februaryCutoff,
    duesUpto: `${MONTHS[0]} ${febYear}`,
    lateMonth: `April ${renewalStartYear}`,
    lateFeeDate1: `${renewalStartYear}-04-15`,
    lateFeeDate2: `${renewalStartYear}-04-16`,
    lateEndDate: `${renewalStartYear}-04-30`,
    noticeYear: String(Number(ymd.slice(0, 4))),
  };
}

export function scheduleWarning(noticeType: TraderNoticeType, month: number): string | null {
  if (noticeType === "RENEWAL" && month !== 1) {
    return "Renewal Notices should ordinarily be generated during the month of January. Do you wish to proceed with notice generation?";
  }
  if (noticeType === "LATE_RENEWAL" && month !== 3) {
    return "Late Renewal Notices should ordinarily be generated during the month of March. Do you wish to proceed with notice generation?";
  }
  return null;
}

export function stripLeadingMs(name: string): string {
  return name.replace(/^\s*m\/s\.?\s*/i, "").trim();
}

export function normalizeLicenceClass(value: string): string {
  const raw = value.trim();
  if (/^[ABC]$/i.test(raw)) return `Class ${raw.toUpperCase()}`;
  const named = /^([ABC])\s*Class$/i.exec(raw);
  if (named?.[1]) return `Class ${named[1].toUpperCase()}`;
  return raw;
}

export function noticeFileName(traderName: string, licenceNo: string, noticeType: TraderNoticeType): string {
  const safe = `${traderName}_${licenceNo}_${noticeType === "RENEWAL" ? "Renewal_Notice" : "Late_Renewal_Notice"}`
    .replace(/[^\w.\-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);
  return `${safe || "notice"}.pdf`;
}

export function mandatoryPlaceholders(noticeType: TraderNoticeType): TraderNoticePlaceholder[] {
  return noticeType === "RENEWAL" ? RENEWAL_MANDATORY_PLACEHOLDERS : LATE_RENEWAL_MANDATORY_PLACEHOLDERS;
}

export function monthYearLabel(ymd: string): string {
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(5, 7));
  if (!year || !month) return ymd;
  return `${MONTHS[month - 1]} ${year}`;
}

export function dayMonthYear(ymd: string): string {
  return formatNoticeDate(ymd);
}

export { pad };
