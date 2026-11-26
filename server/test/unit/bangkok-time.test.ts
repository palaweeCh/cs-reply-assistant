import { describe, expect, it } from "vitest";
import {
  bangkokDay,
  bangkokDayStart,
  bangkokMonthStart,
  nextBangkokMidnight,
  nextBangkokMonthStart,
  secondsUntil,
} from "../../src/usage/bangkok-time.js";

describe("Bangkok calendar", () => {
  it("rolls the day over at 17:00 UTC (00:00 in Bangkok)", () => {
    expect(bangkokDay(new Date("2026-03-01T16:59:59.999Z"))).toBe("2026-03-01");
    expect(bangkokDay(new Date("2026-03-01T17:00:00.000Z"))).toBe("2026-03-02");
  });

  it("finds the next Bangkok midnight and today's start", () => {
    const now = new Date("2026-03-01T20:30:00Z"); // 03:30 on 2 Mar in Bangkok
    expect(nextBangkokMidnight(now).toISOString()).toBe("2026-03-02T17:00:00.000Z");
    expect(bangkokDayStart(now).toISOString()).toBe("2026-03-01T17:00:00.000Z");
  });

  it("finds month boundaries in Bangkok, across a year end", () => {
    const newYearsEveLate = new Date("2026-12-31T18:00:00Z"); // 01:00 on 1 Jan 2027 in Bangkok
    expect(bangkokMonthStart(newYearsEveLate).toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(nextBangkokMonthStart(new Date("2026-12-15T00:00:00Z")).toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });

  it("rounds Retry-After seconds up and never below 1", () => {
    const now = new Date("2026-03-01T16:59:58.500Z");
    expect(secondsUntil(now, nextBangkokMidnight(now))).toBe(2);
    expect(secondsUntil(now, now)).toBe(1);
  });
});
