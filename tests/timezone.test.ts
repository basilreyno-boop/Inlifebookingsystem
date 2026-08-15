import { describe, expect, it } from "vitest";
import {
  addDays,
  civilDateIn,
  clockToMinutes,
  fromISODate,
  minutesToClock,
  timeZoneOffsetMs,
  toISODate,
  utcToZonedParts,
  weekdayOf,
  zonedTimeToUtc,
} from "@/lib/timezone";

const MANILA = "Asia/Manila";
const NEW_YORK = "America/New_York";

describe("zonedTimeToUtc", () => {
  it("converts a fixed-offset zone", () => {
    // Manila is UTC+8 year round, so 09:00 local is 01:00 UTC.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 9 }, 9 * 60, MANILA);
    expect(utc.toISOString()).toBe("2026-03-09T01:00:00.000Z");
  });

  it("uses standard time before a DST transition", () => {
    // 2026-03-07 is still EST (UTC-5): 09:00 local is 14:00 UTC.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 7 }, 9 * 60, NEW_YORK);
    expect(utc.toISOString()).toBe("2026-03-07T14:00:00.000Z");
  });

  it("uses daylight time after a DST transition", () => {
    // US DST began 2026-03-08, so 09:00 on the 9th is EDT (UTC-4) = 13:00 UTC.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 9 }, 9 * 60, NEW_YORK);
    expect(utc.toISOString()).toBe("2026-03-09T13:00:00.000Z");
  });

  it("uses the post-transition offset for a time later on the transition day", () => {
    // Regression: a naive single-pass conversion reads the offset at 04:00 UTC
    // (still EST) and lands an hour late. 04:00 on 2026-03-08 is EDT, = 08:00 UTC.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 8 }, 4 * 60, NEW_YORK);
    expect(utc.toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(utcToZonedParts(utc, NEW_YORK).hour).toBe(4);
  });

  it("picks the first occurrence of an ambiguous fall-back time", () => {
    // 2026-11-01 01:30 happens twice in New York. The earlier one (EDT) wins.
    const utc = zonedTimeToUtc({ year: 2026, month: 11, day: 1 }, 90, NEW_YORK);
    expect(utc.toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(utcToZonedParts(utc, NEW_YORK).hour).toBe(1);
  });

  it("resolves a wall-clock time inside the spring-forward gap", () => {
    // 02:30 never happens on 2026-03-08 in New York. It must still resolve to a
    // real instant rather than NaN — 03:30 EDT is the conventional answer.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 8 }, 2 * 60 + 30, NEW_YORK);
    expect(Number.isNaN(utc.getTime())).toBe(false);
    expect(utc.toISOString()).toBe("2026-03-08T07:30:00.000Z");
  });

  it("handles minutes past midnight that spill into the next day", () => {
    // 25:00 on the 9th is 01:00 on the 10th, local.
    const utc = zonedTimeToUtc({ year: 2026, month: 3, day: 9 }, 25 * 60, MANILA);
    expect(utc.toISOString()).toBe("2026-03-09T17:00:00.000Z");
    expect(civilDateIn(utc, MANILA)).toEqual({ year: 2026, month: 3, day: 10 });
  });

  it("round-trips through utcToZonedParts", () => {
    for (const minutes of [0, 375, 720, 1439]) {
      const utc = zonedTimeToUtc({ year: 2026, month: 7, day: 21 }, minutes, NEW_YORK);
      const parts = utcToZonedParts(utc, NEW_YORK);
      expect(parts.hour * 60 + parts.minute).toBe(minutes);
    }
  });
});

describe("timeZoneOffsetMs", () => {
  it("reports a positive offset east of Greenwich", () => {
    expect(timeZoneOffsetMs(new Date("2026-03-09T00:00:00Z"), MANILA)).toBe(8 * 3_600_000);
  });

  it("reports the shifted offset during daylight time", () => {
    expect(timeZoneOffsetMs(new Date("2026-01-15T00:00:00Z"), NEW_YORK)).toBe(-5 * 3_600_000);
    expect(timeZoneOffsetMs(new Date("2026-07-15T00:00:00Z"), NEW_YORK)).toBe(-4 * 3_600_000);
  });

  it("is unaffected by sub-second components of the instant", () => {
    const offset = timeZoneOffsetMs(new Date("2026-03-09T00:00:00.750Z"), MANILA);
    expect(offset).toBe(8 * 3_600_000);
  });
});

describe("civil date helpers", () => {
  it("computes weekdays", () => {
    expect(weekdayOf({ year: 2026, month: 3, day: 8 })).toBe(0); // Sunday
    expect(weekdayOf({ year: 2026, month: 3, day: 9 })).toBe(1); // Monday
    expect(weekdayOf({ year: 2026, month: 3, day: 14 })).toBe(6); // Saturday
  });

  it("adds days across a month boundary", () => {
    expect(addDays({ year: 2026, month: 2, day: 27 }, 2)).toEqual({ year: 2026, month: 3, day: 1 });
    expect(addDays({ year: 2026, month: 1, day: 1 }, -1)).toEqual({
      year: 2025,
      month: 12,
      day: 31,
    });
  });

  it("formats and parses ISO dates", () => {
    expect(toISODate({ year: 2026, month: 3, day: 9 })).toBe("2026-03-09");
    expect(fromISODate("2026-03-09")).toEqual({ year: 2026, month: 3, day: 9 });
  });

  it("rejects malformed and impossible ISO dates", () => {
    expect(fromISODate("not-a-date")).toBeNull();
    expect(fromISODate("2026-13-01")).toBeNull();
    expect(fromISODate("2026-02-30")).toBeNull();
    expect(fromISODate("2026-3-9")).toBeNull();
  });

  it("reports the local calendar date of an instant", () => {
    // 23:00 UTC is already the next day in Manila.
    expect(civilDateIn(new Date("2026-03-09T23:00:00Z"), MANILA)).toEqual({
      year: 2026,
      month: 3,
      day: 10,
    });
  });
});

describe("clock helpers", () => {
  it("formats minutes as a clock time", () => {
    expect(minutesToClock(0)).toBe("00:00");
    expect(minutesToClock(540)).toBe("09:00");
    expect(minutesToClock(1020)).toBe("17:00");
    expect(minutesToClock(1440)).toBe("00:00");
  });

  it("parses clock times", () => {
    expect(clockToMinutes("09:00")).toBe(540);
    expect(clockToMinutes("9:30")).toBe(570);
    expect(clockToMinutes("24:00")).toBe(1440);
  });

  it("rejects invalid clock times", () => {
    expect(clockToMinutes("25:00")).toBeNull();
    expect(clockToMinutes("09:60")).toBeNull();
    expect(clockToMinutes("morning")).toBeNull();
  });
});
