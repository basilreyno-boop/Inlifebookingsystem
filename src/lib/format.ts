import { utcToZonedParts, type CivilDate } from "./timezone";
import { PAYMENTS_PER_YEAR, WEEKDAY_LABELS, type PaymentFrequency } from "./enums";

/** Currency all premiums and coverage amounts are denominated in. */
export const CURRENCY = "PHP";

export const DEFAULT_TIMEZONE = process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || "Asia/Manila";

/**
 * Money is stored in whole minor units (centavos) so that no arithmetic ever
 * touches a float. Formatting is the only place it becomes a decimal.
 */
export function formatMoney(minorUnits: number, currency = CURRENCY): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(minorUnits / 100);
}

/** Parse a user-entered amount like "1,250.50" into minor units. */
export function parseMoneyToMinorUnits(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function annualisedPremium(premiumMinorUnits: number, frequency: PaymentFrequency): number {
  return premiumMinorUnits * PAYMENTS_PER_YEAR[frequency];
}

function dateFormatter(timeZone: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-PH", { timeZone, ...options });
}

/** `14 Mar 2026`. */
export function formatDate(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  return dateFormatter(timeZone, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

/** `Sat, 14 Mar 2026`. */
export function formatDateWithWeekday(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  return dateFormatter(timeZone, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** `9:00 AM`. */
export function formatTime(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  return dateFormatter(timeZone, { hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}

/** `14 Mar 2026, 9:00 AM`. */
export function formatDateTime(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  return `${formatDate(date, timeZone)}, ${formatTime(date, timeZone)}`;
}

/** `9:00 AM – 9:45 AM`. */
export function formatTimeRange(start: Date, end: Date, timeZone = DEFAULT_TIMEZONE): string {
  return `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
}

/** `Sat, 14 Mar 2026 · 9:00 AM – 9:45 AM`. */
export function formatAppointmentWhen(
  start: Date,
  end: Date,
  timeZone = DEFAULT_TIMEZONE,
): string {
  return `${formatDateWithWeekday(start, timeZone)} · ${formatTimeRange(start, end, timeZone)}`;
}

/** Short timezone name for display, e.g. `PST` or `GMT+8`. */
export function timeZoneAbbreviation(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  const parts = dateFormatter(timeZone, { timeZoneName: "short" }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

/** `in 3 days`, `2 hours ago`, `tomorrow`. */
export function formatRelative(target: Date, now = new Date()): string {
  const diffMs = target.getTime() - now.getTime();
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 365 * 24 * 3_600_000],
    ["month", 30 * 24 * 3_600_000],
    ["day", 24 * 3_600_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];

  for (const [unit, ms] of units) {
    if (Math.abs(diffMs) >= ms) return formatter.format(Math.round(diffMs / ms), unit);
  }

  return "just now";
}

/** `45 min`, `1 hr`, `1 hr 30 min`. */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const hoursLabel = `${hours} hr`;

  return remainder === 0 ? hoursLabel : `${hoursLabel} ${remainder} min`;
}

/** `Monday` from a weekday number. */
export function weekdayLabel(weekday: number): string {
  return WEEKDAY_LABELS[weekday] ?? "Unknown";
}

/** Heading for a day of slots: `Monday, 9 March`. */
export function formatSlotDayHeading(isoDate: string, timeZone = DEFAULT_TIMEZONE): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  // Noon UTC keeps the civil date stable in every timezone we render in.
  const probe = new Date(Date.UTC(year, month - 1, day, 12));
  return dateFormatter(timeZone, { weekday: "long", day: "numeric", month: "long" }).format(probe);
}

/** The civil date "today" is in a given timezone. */
export function todayIn(timeZone = DEFAULT_TIMEZONE, now = new Date()): CivilDate {
  const { year, month, day } = utcToZonedParts(now, timeZone);
  return { year, month, day };
}

/** Value for an `<input type="datetime-local">` rendered in a timezone. */
export function toDateTimeLocalValue(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  const p = utcToZonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Initials for an avatar chip. */
export function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
