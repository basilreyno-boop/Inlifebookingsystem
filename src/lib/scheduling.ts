/**
 * The availability engine.
 *
 * Pure functions with no database or framework imports, so the rules that decide
 * whether a time can be booked are testable in isolation (see tests/scheduling.test.ts)
 * and are reused verbatim by both the slot picker and the write path that
 * re-checks a booking before committing it.
 */

import {
  addDays,
  civilDateIn,
  toISODate,
  utcToZonedParts,
  weekdayOf,
  zonedTimeToUtc,
  type CivilDate,
} from "./timezone";

/** A half-open interval `[start, end)` in epoch milliseconds. */
export interface Interval {
  start: number;
  end: number;
}

export interface WeeklyRule {
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
  /** Minutes from local midnight, inclusive. */
  startMinute: number;
  /** Minutes from local midnight, exclusive. */
  endMinute: number;
}

export interface SchedulingPolicy {
  /** IANA timezone the weekly rules are written in. */
  timezone: string;
  /** Length of a consultation. */
  slotDurationMinutes: number;
  /** Dead time enforced on both sides of every appointment. */
  bufferMinutes: number;
  /** A booking must start at least this many hours from now. */
  minNoticeHours: number;
  /** A booking may not start more than this many days from now. */
  maxAdvanceDays: number;
  /** Max appointments per local calendar day. 0 disables the cap. */
  dailyBookingLimit: number;
  /** Slot start granularity. Defaults to `slotDurationMinutes`. */
  stepMinutes?: number;
}

export interface Slot {
  start: Date;
  end: Date;
  /** `2026-03-14` in the agent's timezone — the grouping key for the picker. */
  localDate: string;
  /** `09:00` in the agent's timezone. */
  localTime: string;
}

export interface GenerateSlotsInput {
  /** Earliest instant the caller cares about. */
  rangeStart: Date;
  /** Latest instant the caller cares about (exclusive). */
  rangeEnd: Date;
  /** Reference "now" — injected rather than read from the clock so this is testable. */
  now: Date;
  rules: WeeklyRule[];
  /** Existing appointments that block time. */
  busy: Interval[];
  /** Leave, training, holidays. Buffers are not applied to these. */
  timeOff?: Interval[];
  policy: SchedulingPolicy;
}

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Do two half-open intervals share any time at all? */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Widen an interval by `minutes` on both sides. */
export function padInterval(interval: Interval, minutes: number): Interval {
  const pad = minutes * MINUTE_MS;
  return { start: interval.start - pad, end: interval.end + pad };
}

/** Collapse overlapping or touching intervals into a minimal sorted set. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];

  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [{ ...sorted[0] }];

  for (const current of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }

  return merged;
}

/**
 * Would booking `candidate` collide with something already on the calendar?
 *
 * `busy` entries are padded by the buffer; `timeOff` is not, because a hard
 * block already covers exactly the time it means to cover.
 */
export function hasConflict(
  candidate: Interval,
  busy: Interval[],
  bufferMinutes: number,
  timeOff: Interval[] = [],
): boolean {
  const blockedByAppointment = busy.some((b) => overlaps(candidate, padInterval(b, bufferMinutes)));
  if (blockedByAppointment) return true;

  return timeOff.some((t) => overlaps(candidate, t));
}

/**
 * Turn weekly rules into the concrete windows they produce over a civil date,
 * as UTC instants. A rule whose `endMinute` exceeds 1440 spills into the next
 * day, which is how a late-evening window is expressed.
 */
export function windowsForDate(
  date: CivilDate,
  rules: WeeklyRule[],
  timezone: string,
): Interval[] {
  const weekday = weekdayOf(date);

  const windows = rules
    .filter((rule) => rule.weekday === weekday && rule.endMinute > rule.startMinute)
    .map((rule) => ({
      start: zonedTimeToUtc(date, rule.startMinute, timezone).getTime(),
      end: zonedTimeToUtc(date, rule.endMinute, timezone).getTime(),
    }));

  return mergeIntervals(windows);
}

/**
 * Every bookable start time for an agent within a range.
 *
 * Applied in order: notice window, booking horizon, weekly rules, time off,
 * existing appointments plus buffers, and the per-day cap.
 */
export function generateSlots(input: GenerateSlotsInput): Slot[] {
  const { rangeStart, rangeEnd, now, rules, busy, policy } = input;
  const timeOff = input.timeOff ?? [];

  const duration = policy.slotDurationMinutes;
  const step = policy.stepMinutes && policy.stepMinutes > 0 ? policy.stepMinutes : duration;
  if (duration <= 0 || rules.length === 0) return [];

  // Clamp the requested range to what policy actually permits.
  const earliest = Math.max(rangeStart.getTime(), now.getTime() + policy.minNoticeHours * HOUR_MS);
  const latest = Math.min(rangeEnd.getTime(), now.getTime() + policy.maxAdvanceDays * DAY_MS);
  if (earliest >= latest) return [];

  const paddedBusy = busy.map((b) => padInterval(b, policy.bufferMinutes));
  const bookingsPerDay = countBookingsPerLocalDay(busy, policy.timezone);

  // Start a day early: a window opened by the previous civil date can run past
  // midnight into the range.
  let cursor = addDays(civilDateIn(new Date(earliest), policy.timezone), -1);
  const lastDate = civilDateIn(new Date(latest), policy.timezone);
  const stopAfter = toISODate(addDays(lastDate, 1));

  const slots: Slot[] = [];

  while (toISODate(cursor) !== stopAfter) {
    const dayKey = toISODate(cursor);
    const overCap =
      policy.dailyBookingLimit > 0 && (bookingsPerDay.get(dayKey) ?? 0) >= policy.dailyBookingLimit;

    if (!overCap) {
      for (const window of windowsForDate(cursor, rules, policy.timezone)) {
        for (let start = window.start; start + duration * MINUTE_MS <= window.end; start += step * MINUTE_MS) {
          const candidate: Interval = { start, end: start + duration * MINUTE_MS };

          if (candidate.start < earliest || candidate.start >= latest) continue;
          if (paddedBusy.some((b) => overlaps(candidate, b))) continue;
          if (timeOff.some((t) => overlaps(candidate, t))) continue;

          const parts = utcToZonedParts(new Date(candidate.start), policy.timezone);
          slots.push({
            start: new Date(candidate.start),
            end: new Date(candidate.end),
            localDate: toISODate(parts),
            localTime: `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`,
          });
        }
      }
    }

    cursor = addDays(cursor, 1);
  }

  // Windows from adjacent days can produce the same start time twice.
  const seen = new Set<number>();
  return slots
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .filter((slot) => {
      const key = slot.start.getTime();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** How many appointments already sit on each local calendar day. */
export function countBookingsPerLocalDay(
  busy: Interval[],
  timezone: string,
): Map<string, number> {
  const counts = new Map<string, number>();

  for (const interval of busy) {
    const key = toISODate(civilDateIn(new Date(interval.start), timezone));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
}

/** Group slots by local day, preserving chronological order within each day. */
export function groupSlotsByDay(slots: Slot[]): { date: string; slots: Slot[] }[] {
  const grouped = new Map<string, Slot[]>();

  for (const slot of slots) {
    const bucket = grouped.get(slot.localDate);
    if (bucket) bucket.push(slot);
    else grouped.set(slot.localDate, [slot]);
  }

  return [...grouped.entries()]
    .map(([date, daySlots]) => ({ date, slots: daySlots }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type BookabilityFailure =
  | "OUTSIDE_WORKING_HOURS"
  | "TOO_SOON"
  | "TOO_FAR_AHEAD"
  | "CONFLICT"
  | "DAILY_LIMIT_REACHED";

export interface BookabilityResult {
  ok: boolean;
  reason?: BookabilityFailure;
}

/**
 * Authoritative check run inside the booking transaction. The slot picker is a
 * convenience; this is what actually decides, so a stale picker or a
 * hand-crafted request cannot double-book an agent.
 */
export function checkBookable(params: {
  start: Date;
  now: Date;
  rules: WeeklyRule[];
  busy: Interval[];
  timeOff?: Interval[];
  policy: SchedulingPolicy;
}): BookabilityResult {
  const { start, now, rules, busy, policy } = params;
  const timeOff = params.timeOff ?? [];

  const candidate: Interval = {
    start: start.getTime(),
    end: start.getTime() + policy.slotDurationMinutes * MINUTE_MS,
  };

  if (candidate.start < now.getTime() + policy.minNoticeHours * HOUR_MS) {
    return { ok: false, reason: "TOO_SOON" };
  }

  if (candidate.start > now.getTime() + policy.maxAdvanceDays * DAY_MS) {
    return { ok: false, reason: "TOO_FAR_AHEAD" };
  }

  // The window may have been opened by the previous civil date and run past
  // midnight, so check both.
  const localDate = civilDateIn(start, policy.timezone);
  const windows = mergeIntervals([
    ...windowsForDate(addDays(localDate, -1), rules, policy.timezone),
    ...windowsForDate(localDate, rules, policy.timezone),
  ]);

  const insideWorkingHours = windows.some(
    (w) => candidate.start >= w.start && candidate.end <= w.end,
  );
  if (!insideWorkingHours) return { ok: false, reason: "OUTSIDE_WORKING_HOURS" };

  if (hasConflict(candidate, busy, policy.bufferMinutes, timeOff)) {
    return { ok: false, reason: "CONFLICT" };
  }

  if (policy.dailyBookingLimit > 0) {
    const dayKey = toISODate(localDate);
    const taken = countBookingsPerLocalDay(busy, policy.timezone).get(dayKey) ?? 0;
    if (taken >= policy.dailyBookingLimit) return { ok: false, reason: "DAILY_LIMIT_REACHED" };
  }

  return { ok: true };
}

export const BOOKABILITY_MESSAGES: Record<BookabilityFailure, string> = {
  OUTSIDE_WORKING_HOURS: "That time is outside the agent's working hours.",
  TOO_SOON: "That time is too soon — the agent needs more notice.",
  TOO_FAR_AHEAD: "That date is further ahead than the agent accepts bookings.",
  CONFLICT: "That time was just taken. Please pick another slot.",
  DAILY_LIMIT_REACHED: "The agent is fully booked on that day.",
};
