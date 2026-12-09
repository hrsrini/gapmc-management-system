/**
 * System-wide calendar date / timezone helpers.
 *
 * - Browser: uses the user's local timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`).
 * - Server: uses the per-request user timezone propagated via `X-User-Timezone` header
 *   (registered through `registerServerTimeZoneProvider`), falling back to `Asia/Kolkata` (IST).
 *
 * Never rely on UTC (`toISOString().slice(0, 10)`) or the server OS clock timezone for
 * business calendar dates or future-date validations.
 */

export const APP_DEFAULT_TIMEZONE = "Asia/Kolkata";

let serverTimeZoneProvider: (() => string | null | undefined) | null = null;

/** Called once on server boot by `server/request-timezone.ts` to bind AsyncLocalStorage. */
export function registerServerTimeZoneProvider(fn: () => string | null | undefined): void {
  serverTimeZoneProvider = fn;
}

const tzValidityCache = new Map<string, boolean>();

export function isValidIanaTimeZone(tz: string | null | undefined): boolean {
  const s = String(tz ?? "").trim();
  if (!s || s.length > 64) return false;
  const cached = tzValidityCache.get(s);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: s }).format(new Date());
    ok = true;
  } catch {
    ok = false;
  }
  if (tzValidityCache.size < 256) tzValidityCache.set(s, ok);
  return ok;
}

export function getEffectiveTimeZone(overrideTz?: string | null): string {
  if (overrideTz && isValidIanaTimeZone(overrideTz)) {
    return overrideTz.trim();
  }
  if (typeof window !== "undefined") {
    try {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (isValidIanaTimeZone(browserTz)) return browserTz;
    } catch {
      /* fall through */
    }
    return APP_DEFAULT_TIMEZONE;
  }
  const reqTz = serverTimeZoneProvider?.();
  if (reqTz && isValidIanaTimeZone(reqTz)) return reqTz.trim();
  return APP_DEFAULT_TIMEZONE;
}

/** Format `d` as `YYYY-MM-DD` in the given (or effective user/IST) timezone. */
export function formatCalendarYmdInTimeZone(d: Date = new Date(), timeZone?: string | null): string {
  const tz = getEffectiveTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${day}`;
}

/**
 * Current calendar date (`YYYY-MM-DD`) in the user's local timezone.
 * - Client: browser local timezone.
 * - Server: request `X-User-Timezone` header (via ALS), defaulting to `Asia/Kolkata` (IST).
 */
export function todayYmdLocal(d: Date = new Date(), timeZone?: string | null): string {
  if (!timeZone && typeof window !== "undefined") {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return formatCalendarYmdInTimeZone(d, timeZone);
}
