/**
 * Payment-date receipts store the business date at noon UTC.
 * That stamp is the receipt date, not the clock time when the receipt was generated.
 */
export function isReceiptBusinessDateStamp(value: string | null | undefined): boolean {
  return /^\d{4}-\d{2}-\d{2}T12:00:00\.000Z$/.test(String(value ?? "").trim());
}

/** True when the value is a real generation instant, not the noon-UTC business-date stamp. */
export function isRealReceiptInstant(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim();
  if (!raw || isReceiptBusinessDateStamp(raw)) return false;
  return !Number.isNaN(new Date(raw).getTime());
}

/** Receipt generation timestamp as `DD-MM-YYYY, HH:MM:SS` in IST. */
export function formatReceiptGeneratedOnIst(isoLike: string | Date | null | undefined): string {
  if (isoLike == null || isoLike === "") return "—";
  const d = isoLike instanceof Date ? isoLike : new Date(String(isoLike));
  if (Number.isNaN(d.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("day")}-${get("month")}-${get("year")}, ${hour}:${get("minute")}:${get("second")}`;
}
