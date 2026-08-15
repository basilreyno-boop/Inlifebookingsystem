/**
 * Timezone helpers built on `Intl` — no external date library.
 *
 * Agent availability is authored in the agent's own timezone ("I work Tuesdays
 * 09:00–17:00"), but every instant is stored in UTC. These helpers convert
 * between the two without drifting across daylight-saving boundaries.
 */

export interface CivilDate {
  year: number;
  /** 1-12. */
  month: number;
  /** 1-31. */
  day: number;
}

export interface ZonedParts extends CivilDate {
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
}

const partsCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let cached = partsCache.get(timeZone);
  if (!cached) {
    cached = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsCache.set(timeZone, cached);
  }
  return cached;
}

/** Decompose an instant into wall-clock parts in the given timezone. */
export function utcToZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => {
    const found = parts.find((p) => p.type === type);
    if (!found) throw new Error(`Missing "${type}" from Intl parts for ${timeZone}`);
    return Number(found.value);
  };

  const year = get("year");
  const month = get("month");
  const day = get("day");
  // `hourCycle: "h23"` should give 0-23, but some engines still emit 24 for
  // midnight. Normalising here keeps the arithmetic below honest.
  const hour = get("hour") % 24;

  return {
    year,
    month,
    day,
    hour,
    minute: get("minute"),
    second: get("second"),
    weekday: weekdayOf({ year, month, day }),
  };
}

/**
 * Offset of `timeZone` from UTC at the given instant, in milliseconds.
 * Positive east of Greenwich (Asia/Manila = +8h = 28_800_000).
 */
export function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = utcToZonedParts(date, timeZone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  // Round to the second: `date` may carry milliseconds that the parts do not.
  return asIfUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Convert a wall-clock time in `timeZone` to the corresponding UTC instant.
 *
 * `minutesFromMidnight` may exceed 1440, which is how an availability window
 * ending at midnight ("22:00–24:00") is expressed.
 */
export function zonedTimeToUtc(
  date: CivilDate,
  minutesFromMidnight: number,
  timeZone: string,
): Date {
  const naive = Date.UTC(date.year, date.month - 1, date.day) + minutesFromMidnight * 60_000;

  // Guess an offset from the naive instant, then verify: a candidate is correct
  // only when the offset in force *at that candidate* is the one used to build
  // it. A single uncorrected pass is wrong for local times that sit just after
  // a DST transition, which is why the result is checked rather than trusted.
  const naiveOffset = timeZoneOffsetMs(new Date(naive), timeZone);
  const firstGuess = naive - naiveOffset;
  const firstGuessOffset = timeZoneOffsetMs(new Date(firstGuess), timeZone);
  if (firstGuessOffset === naiveOffset) return new Date(firstGuess);

  const secondGuess = naive - firstGuessOffset;
  if (timeZoneOffsetMs(new Date(secondGuess), timeZone) === firstGuessOffset) {
    return new Date(secondGuess);
  }

  // Neither candidate is self-consistent, so the requested wall-clock time does
  // not exist — it fell in the hour skipped by a spring-forward transition. Both
  // candidates are wrong by definition; take the later one so the time shifts
  // forward past the gap (02:30 becomes 03:30), matching the usual convention.
  return new Date(Math.max(firstGuess, secondGuess));
}

/** Day of week for a civil date. 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: CivilDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

/** The civil date `days` after the given one (negative values go backwards). */
export function addDays(date: CivilDate, days: number): CivilDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** The calendar date an instant falls on, as seen from `timeZone`. */
export function civilDateIn(date: Date, timeZone: string): CivilDate {
  const { year, month, day } = utcToZonedParts(date, timeZone);
  return { year, month, day };
}

/** `2026-03-14` — stable key for grouping slots by day. */
export function toISODate(date: CivilDate): string {
  return `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(
    date.day,
  ).padStart(2, "0")}`;
}

/** Parse `2026-03-14`. Returns null for anything else. */
export function fromISODate(value: string): CivilDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Reject dates that rolled over, e.g. 2026-02-30.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;

  return { year, month, day };
}

/** `540` -> `"09:00"`. */
export function minutesToClock(minutes: number): string {
  const normalised = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalised / 60);
  const m = normalised % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** `"09:00"` -> `540`. Returns null if malformed or out of range. */
export function clockToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59) return null;

  const total = hours * 60 + minutes;
  return total > 1440 ? null : total;
}
