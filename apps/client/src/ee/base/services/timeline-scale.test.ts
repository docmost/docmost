import { describe, expect, it } from "vitest";
import {
  TIMELINE_SCALES,
  buildBands,
  buildTicks,
  dayToWall,
  dayToYmd,
  formatPeriod,
  snapDay,
  wallToDay,
  ymdToDay,
} from "./timeline-scale";

const today = ymdToDay("2026-11-28");

describe("day conversion", () => {
  it("counts days since the epoch", () => {
    expect(ymdToDay("1970-01-02")).toBe(1);
    expect(ymdToDay("2026-11-28")).toBe(20785);
    expect(dayToYmd(20785)).toBe("2026-11-28");
    expect(dayToYmd(20785.9)).toBe("2026-11-28");
  });

  it("reads and writes wall times as fractional days", () => {
    expect(wallToDay("2026-11-28 18:00")).toBe(20785.75);
    expect(wallToDay("2026-11-28T06:00:00")).toBe(20785.25);
    expect(dayToWall(20785.75)).toBe("2026-11-28 18:00:00");
  });

  it("snaps to a minute grid", () => {
    expect(snapDay(20785.3, 1440)).toBe(20785);
    expect(snapDay(20785.0104, 15)).toBeCloseTo(20785 + 15 / 1440, 9);
  });
});

describe("buildTicks", () => {
  const opts = { weekStart: 1, todayDay: today, locale: "en-US", hour12: true };

  it("lists day ticks inclusive of the end day and marks today", () => {
    const ticks = buildTicks(TIMELINE_SCALES.month, 20785, 20788, opts);
    expect(ticks.map((t) => t.label)).toEqual(["28", "29", "30", "1"]);
    expect(ticks.map((t) => t.isToday)).toEqual([true, false, false, false]);
  });

  it("starts week ticks on the configured first weekday", () => {
    const monday = buildTicks(TIMELINE_SCALES.quarter, 20785, 20801, { ...opts, weekStart: 1 });
    const sunday = buildTicks(TIMELINE_SCALES.quarter, 20785, 20801, { ...opts, weekStart: 0 });
    expect(monday.map((t) => dayToYmd(t.day))).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(sunday.map((t) => dayToYmd(t.day))).toEqual(["2026-11-29", "2026-12-06", "2026-12-13"]);
  });

  it("lists hour and quarter hour ticks", () => {
    const hours = buildTicks(TIMELINE_SCALES.day, 20785, 20785.1, opts);
    expect(hours.map((t) => t.label)).toEqual(["12 AM", "1 AM", "2 AM"]);
    const quarters = buildTicks(TIMELINE_SCALES.hours, 20785, 20785 + 1 / 24, opts);
    expect(quarters.map((t) => t.label)).toEqual(["12:00 AM", "12:15 AM", "12:30 AM", "12:45 AM", "1:00 AM"]);
  });

  it("labels week and two-week days with the short weekday", () => {
    expect(buildTicks(TIMELINE_SCALES.week, 20785, 20785, opts)[0].label).toBe("Sat 28");
  });

  it("starts sub-day ticks at or before fromDay", () => {
    const ticks = buildTicks(TIMELINE_SCALES.day, 20785 + 2.5 / 24, 20785 + 4 / 24, opts);
    expect(ticks.map((t) => t.label)).toEqual(["2 AM", "3 AM", "4 AM"]);
    expect(ticks[0].day).toBeLessThanOrEqual(20785 + 2.5 / 24);
  });

  it("lists month starts at the widest zoom", () => {
    const ticks = buildTicks(TIMELINE_SCALES.fiveYears, 20785, 20850, opts);
    expect(ticks.map((t) => dayToYmd(t.day))).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
  });
});

describe("buildBands", () => {
  it("groups days into month segments", () => {
    const bands = buildBands(TIMELINE_SCALES.month, 20785, 20790, "en-US");
    expect(bands.map((b) => b.label)).toEqual(["November", "December"]);
    expect(dayToYmd(bands[1].start)).toBe("2026-12-01");
    expect(bands[0].end).toBe(bands[1].start);
  });

  it("groups hour scales by day and wide scales by year", () => {
    expect(buildBands(TIMELINE_SCALES.hours, 20785.5, 20786.5, "en-US").map((b) => b.label)).toEqual([
      "Nov 28, 2026",
      "Nov 29, 2026",
    ]);
    expect(buildBands(TIMELINE_SCALES.fiveYears, 20785, 21100, "en-US").map((b) => b.label)).toEqual(["2026", "2027"]);
  });
});

describe("band labels", () => {
  it("adds the year on January only", () => {
    const labels = buildBands(TIMELINE_SCALES.month, ymdToDay("2026-12-15"), ymdToDay("2027-02-10"), "en-US").map((b) => b.label);
    expect(labels).toEqual(["December", "January 2027", "February"]);
  });
});

describe("buildBands at year zoom", () => {
  it("uses month segments", () => {
    const bands = buildBands(TIMELINE_SCALES.year, 20785, 20790, "en-US");
    expect(bands.map((b) => b.label)).toEqual(["November", "December"]);
  });
});

describe("formatPeriod", () => {
  it("names the visible period for each zoom", () => {
    expect(formatPeriod(TIMELINE_SCALES.month, 20785, "en-US")).toBe("November 2026");
    expect(formatPeriod(TIMELINE_SCALES.hours, 20785, "en-US")).toBe("Nov 28, 2026");
    expect(formatPeriod(TIMELINE_SCALES.year, 20785, "en-US")).toBe("2026");
  });
});
