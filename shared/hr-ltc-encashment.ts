/**
 * Shared rules and constants for LTC & Leave Encashment (HR Leave Module).
 * Single configurable required encashment duration (default 10 calendar days, inclusive).
 */

export const LTC_ENCASHMENT_REQUIRED_DAYS = 10;

export const LTC_HARD_COPY_MESSAGE =
  "Please Submit the hard copies to the Head Office, Account section for further processing.";

export const LTC_DISABLED_HELPER_MESSAGE =
  "Leave encashment can be availed only when LTC proposed is Yes.";

export const LTC_REJECTED_BLOCKING_MESSAGE =
  "Leave encashment cannot be approved because the LTC application is rejected.";

export const LTC_ENCASHMENT_ORDER_FILENAME = "LTC_Leave_Encashment_Order.pdf";

/**
 * Compute inclusive calendar days between two YYYY-MM-DD dates.
 * Returns null if either date is invalid, or negative if toDate < fromDate.
 */
export function computeInclusiveCalendarDays(fromYmd: string, toYmd: string): number | null {
  const f = fromYmd.trim();
  const t = toYmd.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const [fy, fm, fd] = f.split("-").map(Number);
  const [ty, tm, td] = t.split("-").map(Number);
  const fromUtc = Date.UTC(fy!, fm! - 1, fd!);
  const toUtc = Date.UTC(ty!, tm! - 1, td!);
  if (!Number.isFinite(fromUtc) || !Number.isFinite(toUtc)) return null;
  if (toUtc < fromUtc) return -1;
  return Math.round((toUtc - fromUtc) / 86_400_000) + 1;
}

export function formatYmdToDmySlash(ymd: string | null | undefined): string {
  const s = String(ymd ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}

export function buildLtcEncashmentServiceBookText(orderNo: string, orderDateYmd: string): string {
  const dmy = formatYmdToDmySlash(orderDateYmd);
  return (
    `Consequent upon the approval of Leave Encashment against the LTC facility for ${LTC_ENCASHMENT_REQUIRED_DAYS} days, ` +
    `an amount of ${LTC_ENCASHMENT_REQUIRED_DAYS} days of Earned Leave has been debited from the Earned Leave Account of the employee, ` +
    `with effect from the date of approval. The Earned Leave Balance has been revised accordingly.\n` +
    `Reference: Order No. ${orderNo.trim()} dated ${dmy}.`
  );
}
