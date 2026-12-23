import { shouldEnforceOpenHours } from "./config";

export interface ParsedOpenHours {
  startMinutes: number;
  endMinutes: number;
  overnight: boolean;
}

const HOURS_RE = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/;

export function parseOpenHours(openHours: string): ParsedOpenHours | null {
  const match = HOURS_RE.exec(openHours.trim());
  if (!match) return null;
  const sh = Number(match[1]);
  const sm = Number(match[2]);
  const eh = Number(match[3]);
  const em = Number(match[4]);
  if (
    sh < 0 ||
    sh > 23 ||
    sm < 0 ||
    sm > 59 ||
    eh < 0 ||
    eh > 23 ||
    em < 0 ||
    em > 59
  ) {
    return null;
  }
  const startMinutes = sh * 60 + sm;
  const endMinutes = eh * 60 + em;
  return {
    startMinutes,
    endMinutes,
    overnight: endMinutes < startMinutes,
  };
}

/**
 * Returns minutes since midnight (0..1439) in Asia/Kolkata timezone.
 * Using Intl.DateTimeFormat guarantees correct IST conversion regardless of
 * the server's local timezone (Vercel runs in UTC).
 */
export function getIstMinutesOfDay(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hourPart = parts.find((p) => p.type === "hour")?.value ?? "0";
  const minutePart = parts.find((p) => p.type === "minute")?.value ?? "0";
  const hour = Number(hourPart) % 24;
  const minute = Number(minutePart);
  return hour * 60 + minute;
}

export function formatIstTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
  }).format(date);
}

/**
 * A restaurant is open only if:
 *  1) restaurant.isOpen === true
 *  2) (when open-hours enforcement is enabled) current IST time is inside open_hours.
 * Overnight windows like "18:00-02:00" treat [18:00, 24:00) and [00:00, 02:00) as open.
 */
export function isWithinOpenHours(openHours: string, now: Date): boolean {
  const parsed = parseOpenHours(openHours);
  if (!parsed) return false; // fail closed on unparseable hours

  const nowMinutes = getIstMinutesOfDay(now);
  if (parsed.startMinutes === parsed.endMinutes) {
    return true; // 24-hour window (e.g. 00:00-00:00)
  }
  if (!parsed.overnight) {
    return nowMinutes >= parsed.startMinutes && nowMinutes < parsed.endMinutes;
  }
  return nowMinutes >= parsed.startMinutes || nowMinutes < parsed.endMinutes;
}

export function isRestaurantOpen(
  restaurant: { isOpen: boolean; openHours: string },
  now: Date = new Date(),
  enforceHours: boolean = shouldEnforceOpenHours()
): { open: boolean; reason?: string } {
  if (!restaurant.isOpen) {
    return { open: false, reason: "MARKED_CLOSED" };
  }
  if (!enforceHours) {
    return { open: true };
  }
  if (!isWithinOpenHours(restaurant.openHours, now)) {
    return { open: false, reason: "OUTSIDE_OPEN_HOURS" };
  }
  return { open: true };
}
