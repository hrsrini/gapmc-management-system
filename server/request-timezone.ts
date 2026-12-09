/**
 * Per-request user timezone propagation via AsyncLocalStorage.
 * Reads `X-User-Timezone` sent by the browser (validated IANA TZ), defaulting to `Asia/Kolkata`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import {
  APP_DEFAULT_TIMEZONE,
  isValidIanaTimeZone,
  registerServerTimeZoneProvider,
  todayYmdLocal,
} from "@shared/app-timezone";

const requestTzStorage = new AsyncLocalStorage<string>();

registerServerTimeZoneProvider(() => requestTzStorage.getStore() ?? APP_DEFAULT_TIMEZONE);

export function requestTimezoneMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const raw = req.header("x-user-timezone");
  const tz = raw && isValidIanaTimeZone(raw) ? raw.trim() : APP_DEFAULT_TIMEZONE;
  requestTzStorage.run(tz, () => next());
}

export function getRequestTimeZone(): string {
  return requestTzStorage.getStore() ?? APP_DEFAULT_TIMEZONE;
}

export function getRequestTodayYmd(d: Date = new Date()): string {
  return todayYmdLocal(d, getRequestTimeZone());
}
