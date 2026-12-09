/**
 * Automatically attach `X-User-Timezone` (IANA timezone from the user's browser)
 * to all same-origin `/api/` fetch requests so server-side date validations
 * always match the user's local calendar date rather than the server clock.
 */
import { APP_DEFAULT_TIMEZONE, isValidIanaTimeZone } from "@shared/app-timezone";

let installed = false;

function resolveBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidIanaTimeZone(tz)) return tz;
  } catch {
    /* ignore */
  }
  return APP_DEFAULT_TIMEZONE;
}

function isSameOriginApiRequest(input: RequestInfo | URL): boolean {
  try {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!rawUrl) return false;
    if (rawUrl.startsWith("/api/")) return true;
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.origin === window.location.origin && parsed.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

export function installTimezoneFetchHeader(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;
  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!isSameOriginApiRequest(input)) {
      return origFetch(input, init);
    }
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    if (!headers.has("X-User-Timezone")) {
      headers.set("X-User-Timezone", resolveBrowserTimeZone());
    }
    return origFetch(input, { ...init, headers });
  };
}
