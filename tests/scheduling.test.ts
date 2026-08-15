import { describe, expect, it } from "vitest";
import {
  checkBookable,
  generateSlots,
  groupSlotsByDay,
  hasConflict,
  mergeIntervals,
  overlaps,
  windowsForDate,
  type Interval,
  type SchedulingPolicy,
  type WeeklyRule,
} from "@/lib/scheduling";

const MANILA = "Asia/Manila";
const NEW_YORK = "America/New_York";

/** Monday 09:00-17:00. 2026-03-09 is a Monday. */
const MONDAY_9_TO_5: WeeklyRule[] = [{ weekday: 1, startMinute: 540, endMinute: 1020 }];

const basePolicy: SchedulingPolicy = {
  timezone: MANILA,
  slotDurationMinutes: 60,
  bufferMinutes: 0,
  minNoticeHours: 0,
  maxAdvanceDays: 60,
  dailyBookingLimit: 0,
};

/** Manila wall-clock helper: `at(9, 0)` on Monday 2026-03-09 => 01:00 UTC. */
function manilaMonday(hour: number, minute = 0): Date {
  return new Date(Date.UTC(2026, 2, 9, hour - 8, minute));
}

function busyBlock(startHour: number, endHour: number): Interval {
  return { start: manilaMonday(startHour).getTime(), end: manilaMonday(endHour).getTime() };
}

const WEEK_START = new Date("2026-03-08T00:00:00Z");
const WEEK_END = new Date("2026-03-11T00:00:00Z");
const EARLY_MARCH = new Date("2026-03-01T00:00:00Z");

describe("interval primitives", () => {
  it("treats intervals as half-open", () => {
    expect(overlaps({ start: 0, end: 10 }, { start: 10, end: 20 })).toBe(false);
    expect(overlaps({ start: 0, end: 11 }, { start: 10, end: 20 })).toBe(true);
    expect(overlaps({ start: 5, end: 6 }, { start: 0, end: 20 })).toBe(true);
  });

  it("merges overlapping and touching intervals", () => {
    const merged = mergeIntervals([
      { start: 30, end: 40 },
      { start: 0, end: 10 },
      { start: 10, end: 20 },
      { start: 35, end: 50 },
    ]);
    expect(merged).toEqual([
      { start: 0, end: 20 },
      { start: 30, end: 50 },
    ]);
  });

  it("returns an empty set for no intervals", () => {
    expect(mergeIntervals([])).toEqual([]);
  });
});

describe("windowsForDate", () => {
  it("produces a UTC window from a local weekly rule", () => {
    const [window] = windowsForDate({ year: 2026, month: 3, day: 9 }, MONDAY_9_TO_5, MANILA);
    expect(new Date(window.start).toISOString()).toBe("2026-03-09T01:00:00.000Z");
    expect(new Date(window.end).toISOString()).toBe("2026-03-09T09:00:00.000Z");
  });

  it("produces nothing on a weekday with no rule", () => {
    // 2026-03-10 is a Tuesday.
    expect(windowsForDate({ year: 2026, month: 3, day: 10 }, MONDAY_9_TO_5, MANILA)).toEqual([]);
  });

  it("ignores rules whose end is not after their start", () => {
    const rules: WeeklyRule[] = [{ weekday: 1, startMinute: 600, endMinute: 600 }];
    expect(windowsForDate({ year: 2026, month: 3, day: 9 }, rules, MANILA)).toEqual([]);
  });

  it("merges two rules that touch into a single window", () => {
    const rules: WeeklyRule[] = [
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 1, startMinute: 720, endMinute: 1020 },
    ];
    const windows = windowsForDate({ year: 2026, month: 3, day: 9 }, rules, MANILA);
    expect(windows).toHaveLength(1);
    expect(new Date(windows[0].end).toISOString()).toBe("2026-03-09T09:00:00.000Z");
  });
});

describe("generateSlots", () => {
  it("fills a working day with back-to-back slots", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [],
      policy: basePolicy,
    });

    expect(slots).toHaveLength(8);
    expect(slots.map((s) => s.localTime)).toEqual([
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
    ]);
    expect(slots.every((s) => s.localDate === "2026-03-09")).toBe(true);
  });

  it("never returns a slot that runs past the end of the window", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [],
      policy: { ...basePolicy, slotDurationMinutes: 90 },
    });

    // 09:00-17:00 fits five 90-minute slots; the sixth would end at 18:00.
    expect(slots.map((s) => s.localTime)).toEqual(["09:00", "10:30", "12:00", "13:30", "15:00"]);
  });

  it("honours a step smaller than the slot duration", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: [{ weekday: 1, startMinute: 540, endMinute: 660 }], // 09:00-11:00
      busy: [],
      policy: { ...basePolicy, stepMinutes: 30 },
    });

    expect(slots.map((s) => s.localTime)).toEqual(["09:00", "09:30", "10:00"]);
  });

  it("removes slots taken by an existing appointment", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [busyBlock(11, 12)],
      policy: basePolicy,
    });

    expect(slots.map((s) => s.localTime)).not.toContain("11:00");
    expect(slots).toHaveLength(7);
  });

  it("applies the buffer on both sides of an existing appointment", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [busyBlock(11, 12)],
      policy: { ...basePolicy, bufferMinutes: 15 },
    });

    // 10:00 and 12:00 fall inside the 15-minute shoulders of the 11:00 booking.
    expect(slots.map((s) => s.localTime)).toEqual(["09:00", "13:00", "14:00", "15:00", "16:00"]);
  });

  it("excludes time off without applying a buffer to it", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [],
      timeOff: [busyBlock(12, 15)],
      policy: { ...basePolicy, bufferMinutes: 15 },
    });

    // 12:00, 13:00 and 14:00 are blocked; 11:00 and 15:00 survive because time
    // off does not get shoulders.
    expect(slots.map((s) => s.localTime)).toEqual([
      "09:00",
      "10:00",
      "11:00",
      "15:00",
      "16:00",
    ]);
  });

  it("respects the minimum notice period", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: manilaMonday(8), // Monday 08:00 local
      rules: MONDAY_9_TO_5,
      busy: [],
      policy: { ...basePolicy, minNoticeHours: 4 },
    });

    // Earliest permitted start is 12:00 local.
    expect(slots.map((s) => s.localTime)).toEqual(["12:00", "13:00", "14:00", "15:00", "16:00"]);
  });

  it("respects the booking horizon", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [],
      policy: { ...basePolicy, maxAdvanceDays: 3 },
    });

    expect(slots).toEqual([]);
  });

  it("closes a day once the daily booking limit is reached", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [busyBlock(9, 10), busyBlock(11, 12)],
      policy: { ...basePolicy, dailyBookingLimit: 2 },
    });

    expect(slots).toEqual([]);
  });

  it("returns nothing when the agent has no availability rules", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now: EARLY_MARCH,
      rules: [],
      busy: [],
      policy: basePolicy,
    });

    expect(slots).toEqual([]);
  });

  it("returns nothing when the range is inverted", () => {
    const slots = generateSlots({
      rangeStart: WEEK_END,
      rangeEnd: WEEK_START,
      now: EARLY_MARCH,
      rules: MONDAY_9_TO_5,
      busy: [],
      policy: basePolicy,
    });

    expect(slots).toEqual([]);
  });

  it("carries a late window past midnight onto the next local day", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: new Date("2026-03-12T00:00:00Z"),
      now: EARLY_MARCH,
      rules: [{ weekday: 1, startMinute: 22 * 60, endMinute: 25 * 60 }], // Mon 22:00 - Tue 01:00
      busy: [],
      policy: basePolicy,
    });

    expect(slots.map((s) => `${s.localDate} ${s.localTime}`)).toEqual([
      "2026-03-09 22:00",
      "2026-03-09 23:00",
      "2026-03-10 00:00",
    ]);
  });

  it("does not emit duplicate start times when windows from adjacent days meet", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: new Date("2026-03-12T00:00:00Z"),
      now: EARLY_MARCH,
      rules: [
        { weekday: 1, startMinute: 22 * 60, endMinute: 26 * 60 }, // Mon 22:00 - Tue 02:00
        { weekday: 2, startMinute: 0, endMinute: 3 * 60 }, // Tue 00:00 - 03:00
      ],
      busy: [],
      policy: basePolicy,
    });

    const starts = slots.map((s) => s.start.getTime());
    expect(new Set(starts).size).toBe(starts.length);
    expect(slots.map((s) => `${s.localDate} ${s.localTime}`)).toEqual([
      "2026-03-09 22:00",
      "2026-03-09 23:00",
      "2026-03-10 00:00",
      "2026-03-10 01:00",
      "2026-03-10 02:00",
    ]);
  });

  it("keeps local times stable across a daylight-saving transition", () => {
    // 2026-03-08 is the US spring-forward date. A 09:00-17:00 Sunday window must
    // still read as 09:00..16:00 locally, even though the day is 23 hours long.
    const slots = generateSlots({
      rangeStart: new Date("2026-03-08T00:00:00Z"),
      rangeEnd: new Date("2026-03-09T12:00:00Z"),
      now: EARLY_MARCH,
      rules: [{ weekday: 0, startMinute: 540, endMinute: 1020 }],
      busy: [],
      policy: { ...basePolicy, timezone: NEW_YORK },
    });

    expect(slots.map((s) => s.localTime)).toEqual([
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
    ]);
    // 09:00 EDT is 13:00 UTC.
    expect(slots[0].start.toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });

  it("skips the wall-clock hour lost to spring forward", () => {
    // 00:00-06:00 local on the transition day is only five real hours, and
    // 02:00 local never happens.
    const slots = generateSlots({
      rangeStart: new Date("2026-03-08T00:00:00Z"),
      rangeEnd: new Date("2026-03-09T00:00:00Z"),
      now: EARLY_MARCH,
      rules: [{ weekday: 0, startMinute: 0, endMinute: 360 }],
      busy: [],
      policy: { ...basePolicy, timezone: NEW_YORK },
    });

    expect(slots.map((s) => s.localTime)).toEqual(["00:00", "01:00", "03:00", "04:00", "05:00"]);
  });
});

describe("groupSlotsByDay", () => {
  it("buckets slots by local date in chronological order", () => {
    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: new Date("2026-03-12T00:00:00Z"),
      now: EARLY_MARCH,
      rules: [
        { weekday: 1, startMinute: 540, endMinute: 660 },
        { weekday: 2, startMinute: 540, endMinute: 660 },
      ],
      busy: [],
      policy: basePolicy,
    });

    const grouped = groupSlotsByDay(slots);
    expect(grouped.map((g) => g.date)).toEqual(["2026-03-09", "2026-03-10"]);
    expect(grouped[0].slots.map((s) => s.localTime)).toEqual(["09:00", "10:00"]);
  });

  it("returns an empty list for no slots", () => {
    expect(groupSlotsByDay([])).toEqual([]);
  });
});

describe("hasConflict", () => {
  const candidate = { start: manilaMonday(11).getTime(), end: manilaMonday(12).getTime() };

  it("passes when the calendar is clear", () => {
    expect(hasConflict(candidate, [], 15)).toBe(false);
  });

  it("catches a direct overlap", () => {
    expect(hasConflict(candidate, [busyBlock(11, 12)], 0)).toBe(true);
  });

  it("allows back-to-back bookings when there is no buffer", () => {
    expect(hasConflict(candidate, [busyBlock(10, 11)], 0)).toBe(false);
  });

  it("rejects back-to-back bookings once a buffer is set", () => {
    expect(hasConflict(candidate, [busyBlock(10, 11)], 15)).toBe(true);
  });

  it("catches an overlap with time off", () => {
    expect(hasConflict(candidate, [], 0, [busyBlock(11, 13)])).toBe(true);
  });
});

describe("checkBookable", () => {
  const bookableArgs = {
    now: EARLY_MARCH,
    rules: MONDAY_9_TO_5,
    busy: [] as Interval[],
    policy: basePolicy,
  };

  it("accepts a slot inside working hours", () => {
    expect(checkBookable({ ...bookableArgs, start: manilaMonday(10) })).toEqual({ ok: true });
  });

  it("accepts a slot that ends exactly when the window closes", () => {
    expect(checkBookable({ ...bookableArgs, start: manilaMonday(16) })).toEqual({ ok: true });
  });

  it("rejects a slot that would run past the end of the window", () => {
    expect(checkBookable({ ...bookableArgs, start: manilaMonday(16, 30) })).toEqual({
      ok: false,
      reason: "OUTSIDE_WORKING_HOURS",
    });
  });

  it("rejects a slot before the working day starts", () => {
    expect(checkBookable({ ...bookableArgs, start: manilaMonday(8) })).toEqual({
      ok: false,
      reason: "OUTSIDE_WORKING_HOURS",
    });
  });

  it("rejects a day the agent does not work", () => {
    const tuesday = new Date(manilaMonday(10).getTime() + 24 * 3_600_000);
    expect(checkBookable({ ...bookableArgs, start: tuesday })).toEqual({
      ok: false,
      reason: "OUTSIDE_WORKING_HOURS",
    });
  });

  it("rejects a booking made with too little notice", () => {
    expect(
      checkBookable({
        ...bookableArgs,
        start: manilaMonday(10),
        now: manilaMonday(8),
        policy: { ...basePolicy, minNoticeHours: 12 },
      }),
    ).toEqual({ ok: false, reason: "TOO_SOON" });
  });

  it("rejects a booking beyond the horizon", () => {
    expect(
      checkBookable({
        ...bookableArgs,
        start: manilaMonday(10),
        policy: { ...basePolicy, maxAdvanceDays: 3 },
      }),
    ).toEqual({ ok: false, reason: "TOO_FAR_AHEAD" });
  });

  it("rejects a slot that collides with an existing appointment", () => {
    expect(
      checkBookable({ ...bookableArgs, start: manilaMonday(10), busy: [busyBlock(10, 11)] }),
    ).toEqual({ ok: false, reason: "CONFLICT" });
  });

  it("rejects a slot inside the buffer of an existing appointment", () => {
    expect(
      checkBookable({
        ...bookableArgs,
        start: manilaMonday(10),
        busy: [busyBlock(9, 10)],
        policy: { ...basePolicy, bufferMinutes: 15 },
      }),
    ).toEqual({ ok: false, reason: "CONFLICT" });
  });

  it("rejects a slot once the day is at its limit", () => {
    expect(
      checkBookable({
        ...bookableArgs,
        start: manilaMonday(15),
        busy: [busyBlock(9, 10), busyBlock(11, 12)],
        policy: { ...basePolicy, dailyBookingLimit: 2 },
      }),
    ).toEqual({ ok: false, reason: "DAILY_LIMIT_REACHED" });
  });

  it("accepts a slot in a window that opened on the previous local day", () => {
    const rules: WeeklyRule[] = [{ weekday: 1, startMinute: 22 * 60, endMinute: 25 * 60 }];
    // Tuesday 00:00 Manila, inside the window opened by Monday's rule.
    const start = new Date(Date.UTC(2026, 2, 9, 16, 0));
    expect(checkBookable({ ...bookableArgs, rules, start })).toEqual({ ok: true });
  });

  it("agrees with generateSlots on every slot it offers", () => {
    const policy: SchedulingPolicy = { ...basePolicy, bufferMinutes: 15, minNoticeHours: 2 };
    const busy = [busyBlock(11, 12)];
    const now = EARLY_MARCH;

    const slots = generateSlots({
      rangeStart: WEEK_START,
      rangeEnd: WEEK_END,
      now,
      rules: MONDAY_9_TO_5,
      busy,
      policy,
    });

    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(checkBookable({ start: slot.start, now, rules: MONDAY_9_TO_5, busy, policy })).toEqual({
        ok: true,
      });
    }
  });
});
