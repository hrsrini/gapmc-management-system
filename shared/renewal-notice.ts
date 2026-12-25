/**
 * Leave & Licence renewal notice — letter values from the agreement and Location Master.
 */
import { addDaysYmd } from "@shared/premises-agreement";
import { calcAgreementEndDate } from "@shared/leave-licence-agreement";

/** Renewal period printed when the agreement has no renewal tenure. */
export const DEFAULT_RENEWAL_NOTICE_MONTHS = 11;

export function ymdToNoticeDate(ymd: string | null | undefined): string {
  const s = String(ymd ?? "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s || "";
}

export function renewalNoticeTenureMonths(tenureMonths?: number | null): number {
  const n = Math.floor(Number(tenureMonths));
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_RENEWAL_NOTICE_MONTHS;
}

/** Day after the current agreement ends, through that date plus the renewal tenure. */
export function renewalNoticePeriod(args: {
  agreementToDate: string;
  tenureMonths?: number | null;
}): { fromDate: string; toDate: string; months: number; executeByDate: string } {
  const months = renewalNoticeTenureMonths(args.tenureMonths);
  const fromDate = addDaysYmd(String(args.agreementToDate ?? "").slice(0, 10), 1) ?? "";
  const toDate = fromDate ? calcAgreementEndDate(fromDate, months) ?? "" : "";
  // Sample notice: execute on or before the first day of the renewal period.
  return { fromDate, toDate, months, executeByDate: fromDate };
}

export function renewalNoticeReference(args: {
  premisesIds: string[];
  locationCode: string;
  noticeDate: string;
}): string {
  const premises = args.premisesIds.map((id) => String(id ?? "").trim()).filter(Boolean).join(", ") || "Premises";
  const code = String(args.locationCode ?? "").trim() || "LOC";
  const year = String(args.noticeDate ?? "").slice(0, 4) || String(new Date().getFullYear());
  return `GAPLMB/${premises}/${code}-${year}/`;
}

export function renewalNoticePremisesLine(args: { assetType?: string | null; premisesId?: string | null }): string {
  const type = String(args.assetType ?? "").trim() || "Premises";
  const id = String(args.premisesId ?? "").trim();
  return id ? `${type} No. ${id}` : type;
}
