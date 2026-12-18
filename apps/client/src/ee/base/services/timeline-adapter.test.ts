import { describe, expect, it, vi } from "vitest";
import type { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
import {
  applyTimelineEdit,
  dragCreateRange,
  isTimelineSourceEditable,
  offscreenSide,
  placeholderRange,
  rangeToCells,
  readTimelineRange,
  resolveTimelineSource,
  snapForSource,
  type TimelineDateSource,
} from "./timeline-adapter";
import { TIMELINE_SCALES, dayToWall, wallToDay, ymdToDay } from "./timeline-scale";

const BERLIN = "Europe/Berlin";

const prop = (id: string, type: string, typeOptions: object = {}, extra: object = {}) =>
  ({ id, name: id, type, typeOptions, ...extra }) as unknown as IBaseProperty;
const dateProp = (id: string, dateKind: "date" | "datetime" = "date") =>
  prop(id, "date", { includeTime: dateKind === "datetime" });
const row = (cells: Record<string, unknown>, extra: object = {}) =>
  ({ id: "r1", cells, createdAt: "2026-11-05T10:00:00.000Z", updatedAt: "2026-11-06T10:00:00.000Z", ...extra }) as unknown as IBaseRow;

describe("resolveTimelineSource", () => {
  const start = dateProp("start");
  const end = dateProp("end");

  it("returns the date property and its end property", () => {
    const source = resolveTimelineSource([start, end], { datePropertyId: "start", endPropertyId: "end" });
    expect(source?.start.id).toBe("start");
    expect(source?.end?.id).toBe("end");
  });

  it("is null when the date property is deleted or no longer a date", () => {
    expect(resolveTimelineSource([end], { datePropertyId: "start" })).toBeNull();
    expect(resolveTimelineSource([prop("start", "text"), end], { datePropertyId: "start" })).toBeNull();
    expect(resolveTimelineSource([start], undefined)).toBeNull();
  });

  it("drops a deleted or non-date end property", () => {
    expect(resolveTimelineSource([start], { datePropertyId: "start", endPropertyId: "end" })?.end).toBeUndefined();
    expect(
      resolveTimelineSource([start, prop("end", "text")], { datePropertyId: "start", endPropertyId: "end" })?.end,
    ).toBeUndefined();
    expect(
      resolveTimelineSource([start, prop("end", "createdAt")], { datePropertyId: "start", endPropertyId: "end" })?.end,
    ).toBeUndefined();
  });
});

describe("readTimelineRange", () => {
  const source: TimelineDateSource = { start: dateProp("d") };

  it("reads a date-only range with an inclusive end", () => {
    const range = readTimelineRange(row({ d: { start: "2026-11-03", end: "2026-11-10" } }), source, "UTC");
    expect(range).toEqual({ startDay: ymdToDay("2026-11-03"), endDay: ymdToDay("2026-11-10") + 1 });
  });

  it("makes a start-only or reversed date cell one day long", () => {
    const one = { startDay: ymdToDay("2026-11-03"), endDay: ymdToDay("2026-11-03") + 1 };
    expect(readTimelineRange(row({ d: { start: "2026-11-03" } }), source, "UTC")).toEqual(one);
    expect(readTimelineRange(row({ d: { start: "2026-11-03", end: "2026-11-01" } }), source, "UTC")).toEqual(one);
  });

  it("is null for an empty cell", () => {
    expect(readTimelineRange(row({}), source, "UTC")).toBeNull();
  });

  it("reads a datetime range in the zone and defaults to one hour", () => {
    const dt: TimelineDateSource = { start: dateProp("d", "datetime") };
    const range = readTimelineRange(
      row({ d: { start: "2026-11-28T08:00:00.000Z", end: "2026-11-28T10:30:00.000Z" } }),
      dt,
      BERLIN,
    );
    expect(range).toEqual({ startDay: wallToDay("2026-11-28 09:00"), endDay: wallToDay("2026-11-28 11:30") });
    const open = readTimelineRange(row({ d: { start: "2026-11-28T08:00:00.000Z" } }), dt, BERLIN);
    expect(open?.endDay).toBeCloseTo(wallToDay("2026-11-28 10:00"), 9);
  });

  it("reads the end from a separate property, inclusive for dates", () => {
    const two: TimelineDateSource = { start: dateProp("s"), end: dateProp("e") };
    const range = readTimelineRange(
      row({ s: { start: "2026-11-03", end: "2026-12-30" }, e: { start: "2026-11-05" } }),
      two,
      "UTC",
    );
    expect(range).toEqual({ startDay: ymdToDay("2026-11-03"), endDay: ymdToDay("2026-11-05") + 1 });
  });

  it("reads createdAt through the system accessor and is read only", () => {
    const created: TimelineDateSource = { start: prop("c", "createdAt") };
    const range = readTimelineRange(row({}), created, "UTC");
    expect(range?.startDay).toBeCloseTo(wallToDay("2026-11-05 10:00"), 9);
    expect(isTimelineSourceEditable(created)).toBe(false);
  });
});

describe("isTimelineSourceEditable", () => {
  it("needs date properties that are not converting", () => {
    expect(isTimelineSourceEditable({ start: dateProp("s"), end: dateProp("e") })).toBe(true);
    expect(isTimelineSourceEditable({ start: dateProp("s"), end: prop("e", "lastEditedAt") })).toBe(false);
    expect(isTimelineSourceEditable({ start: prop("s", "date", {}, { pendingType: "text" }) })).toBe(false);
  });
});

describe("applyTimelineEdit", () => {
  const range = { startDay: 10, endDay: 14 };

  it("moves keeping the length", () => {
    expect(applyTimelineEdit(range, { mode: "move", deltaDays: 3 }, 1)).toEqual({ startDay: 13, endDay: 17 });
  });

  it("stops the start edge before the end and the end edge after the start", () => {
    expect(applyTimelineEdit(range, { mode: "start", deltaDays: 9 }, 1)).toEqual({ startDay: 13, endDay: 14 });
    expect(applyTimelineEdit(range, { mode: "start", deltaDays: -2 }, 1)).toEqual({ startDay: 8, endDay: 14 });
    expect(applyTimelineEdit(range, { mode: "end", deltaDays: -9 }, 1)).toEqual({ startDay: 10, endDay: 11 });
    expect(applyTimelineEdit(range, { mode: "end", deltaDays: 2 }, 1)).toEqual({ startDay: 10, endDay: 16 });
  });
});

describe("applyTimelineEdit short ranges", () => {
  const hour = { startDay: 10, endDay: 10 + 1 / 24 };

  it("never moves an edge against the drag when the range is under minDays", () => {
    expect(applyTimelineEdit(hour, { mode: "start", deltaDays: 0.1 }, 1)).toEqual(hour);
    expect(applyTimelineEdit(hour, { mode: "start", deltaDays: 0 }, 1)).toEqual(hour);
    expect(applyTimelineEdit(hour, { mode: "end", deltaDays: -0.1 }, 1).endDay).toBe(hour.endDay);
    expect(applyTimelineEdit(hour, { mode: "end", deltaDays: 0 }, 1)).toEqual(hour);
  });
});

describe("rangeToCells", () => {
  const single: TimelineDateSource = { start: dateProp("d") };
  const day = ymdToDay("2026-11-03");

  it("writes a start and end, collapsing one day to a start", () => {
    const r = row({ d: { start: "2026-11-03" } });
    expect(rangeToCells({ startDay: day, endDay: day + 4 }, r, single, "UTC")).toEqual({
      d: { start: "2026-11-03", end: "2026-11-06" },
    });
    expect(rangeToCells({ startDay: day + 2, endDay: day + 3 }, r, single, "UTC")).toEqual({
      d: { start: "2026-11-05" },
    });
  });

  it("is null when nothing changed", () => {
    const r = row({ d: { start: "2026-11-03", end: "2026-11-05" } });
    expect(rangeToCells({ startDay: day, endDay: day + 3 }, r, single, "UTC")).toBeNull();
  });

  it("is null for a read only source", () => {
    const source: TimelineDateSource = { start: prop("c", "createdAt") };
    expect(rangeToCells({ startDay: day, endDay: day + 1 }, row({}), source, "UTC")).toBeNull();
  });

  it("writes fresh cells for an undated row", () => {
    expect(rangeToCells({ startDay: day, endDay: day + 1 }, row({}), single, "UTC")).toEqual({
      d: { start: "2026-11-03" },
    });
    expect(rangeToCells({ startDay: day, endDay: day + 3 }, row({ d: null }), single, "UTC")).toEqual({
      d: { start: "2026-11-03", end: "2026-11-05" },
    });
  });

  it("writes fresh datetime cells for an undated row", () => {
    const dt: TimelineDateSource = { start: dateProp("d", "datetime") };
    const nine = wallToDay("2026-11-28 09:00");
    expect(rangeToCells({ startDay: nine, endDay: nine + 1 / 24 }, row({}), dt, BERLIN)).toEqual({
      d: { start: "2026-11-28T08:00:00.000Z" },
    });
    expect(rangeToCells({ startDay: nine, endDay: nine + 1 / 96 }, row({}), dt, BERLIN)).toEqual({
      d: { start: "2026-11-28T08:00:00.000Z", end: "2026-11-28T08:15:00.000Z" },
    });
  });

  it("writes fresh cells to both properties of an undated row", () => {
    const two: TimelineDateSource = { start: dateProp("s"), end: dateProp("e") };
    expect(rangeToCells({ startDay: day, endDay: day + 3 }, row({}), two, "UTC")).toEqual({
      s: { start: "2026-11-03" },
      e: { start: "2026-11-05" },
    });
    expect(rangeToCells({ startDay: day, endDay: day + 1 }, row({}), two, "UTC")).toEqual({
      s: { start: "2026-11-03" },
    });
    expect(
      rangeToCells({ startDay: day, endDay: day + 3 }, row({ e: { start: "2026-12-01" } }), two, "UTC"),
    ).toEqual({ s: { start: "2026-11-03" }, e: { start: "2026-11-05" } });
  });

  const two: TimelineDateSource = { start: dateProp("s"), end: dateProp("e") };
  const moveTwo = (cells: Record<string, unknown>, deltaDays: number) => {
    const r = row(cells);
    const range = readTimelineRange(r, two, "UTC")!;
    const written = rangeToCells(applyTimelineEdit(range, { mode: "move", deltaDays }, 1), r, two, "UTC");
    return { written, reread: readTimelineRange(row({ ...cells, ...written }), two, "UTC") };
  };

  it("moves the start cell's own end with its start", () => {
    const r = row({ s: { start: "2026-11-03", end: "2026-11-30" }, e: { start: "2026-11-05" } });
    expect(rangeToCells({ startDay: day + 1, endDay: day + 4 }, r, two, "UTC")).toEqual({
      s: { start: "2026-11-04", end: "2026-12-01" },
      e: { start: "2026-11-06" },
    });
  });

  it("writes both properties when the start passes its own end (case A)", () => {
    const { written, reread } = moveTwo({ s: { start: "2026-11-03", end: "2026-11-30" }, e: { start: "2026-11-05" } }, 30);
    expect(written).toEqual({ s: { start: "2026-12-03", end: "2026-12-30" }, e: { start: "2026-12-05" } });
    expect(reread).toEqual({ startDay: ymdToDay("2026-12-03"), endDay: ymdToDay("2026-12-05") + 1 });
  });

  it("writes both properties when the end cell has its own end (case B)", () => {
    const { written, reread } = moveTwo(
      { s: { start: "2026-11-03" }, e: { start: "2026-11-05", end: "2026-11-07" } },
      5,
    );
    expect(written).toEqual({ s: { start: "2026-11-08" }, e: { start: "2026-11-10", end: "2026-11-12" } });
    expect(reread).toEqual({ startDay: ymdToDay("2026-11-08"), endDay: ymdToDay("2026-11-10") + 1 });
  });

  it("returns null for the whole edit when one side would be invalid", () => {
    const r = row({ s: { start: "2026-11-03" }, e: { start: "2026-11-05" } });
    const past = ymdToDay("9999-12-30");
    expect(rangeToCells({ startDay: past, endDay: past + 5 }, r, two, "UTC")).toBeNull();
  });

  it("keeps an explicit one-hour datetime end", () => {
    const dt: TimelineDateSource = { start: dateProp("d", "datetime") };
    const r = row({ d: { start: "2026-11-28T08:00:00.000Z", end: "2026-11-28T09:00:00.000Z" } });
    const range = readTimelineRange(r, dt, "UTC")!;
    expect(rangeToCells(range, r, dt, "UTC")).toBeNull();
    expect(rangeToCells(applyTimelineEdit(range, { mode: "move", deltaDays: 1 }, 1 / 24), r, dt, "UTC")).toEqual({
      d: { start: "2026-11-29T08:00:00.000Z", end: "2026-11-29T09:00:00.000Z" },
    });
  });

  it("collapses a datetime cell that had no end", () => {
    const dt: TimelineDateSource = { start: dateProp("d", "datetime") };
    const r = row({ d: { start: "2026-11-28T08:00:00.000Z" } });
    const range = readTimelineRange(r, dt, "UTC")!;
    expect(rangeToCells(applyTimelineEdit(range, { mode: "move", deltaDays: 1 }, 1 / 24), r, dt, "UTC")).toEqual({
      d: { start: "2026-11-29T08:00:00.000Z" },
    });
  });

  it("only writes the property that changed", () => {
    const two: TimelineDateSource = { start: dateProp("s"), end: dateProp("e") };
    const r = row({ s: { start: "2026-11-03" }, e: { start: "2026-11-05" } });
    expect(rangeToCells({ startDay: day, endDay: day + 5 }, r, two, "UTC")).toEqual({
      e: { start: "2026-11-07" },
    });
  });

  it("round-trips datetime across a DST change in Europe/Berlin", () => {
    const dt: TimelineDateSource = { start: dateProp("d", "datetime") };
    const r = row({ d: { start: "2026-10-24T07:00:00.000Z" } });
    const before = readTimelineRange(r, dt, BERLIN)!;
    expect(dayToWall(before.startDay)).toBe("2026-10-24 09:00:00");
    const moved = applyTimelineEdit(before, { mode: "move", deltaDays: 2 }, 1 / 24);
    const cells = rangeToCells(moved, r, dt, BERLIN)!;
    const after = readTimelineRange(row(cells as Record<string, unknown>), dt, BERLIN)!;
    expect(dayToWall(after.startDay)).toBe("2026-10-26 09:00:00");
  });
});

describe("offscreenSide", () => {
  it("reports which side the bar is on", () => {
    expect(offscreenSide({ startDay: 1, endDay: 3 }, 5, 20)).toBe("left");
    expect(offscreenSide({ startDay: 25, endDay: 30 }, 5, 20)).toBe("right");
    expect(offscreenSide({ startDay: 4, endDay: 6 }, 5, 20)).toBeNull();
    expect(offscreenSide(null, 5, 20)).toBeNull();
  });
});

describe("snapping and creating", () => {
  const dateSource: TimelineDateSource = { start: dateProp("d") };
  const timeSource: TimelineDateSource = { start: dateProp("d", "datetime") };

  it("snaps by day for date-only sources and the scale otherwise", () => {
    expect(snapForSource(dateSource, TIMELINE_SCALES.hours)).toBe(1440);
    expect(snapForSource(timeSource, TIMELINE_SCALES.hours)).toBe(15);
    expect(snapForSource(timeSource, TIMELINE_SCALES.month)).toBe(1440);
  });

  it("places a placeholder of one snap unit at hour scales, otherwise one day", () => {
    const day = 20785 + 0.51;
    const hour = placeholderRange(day, timeSource, TIMELINE_SCALES.day);
    expect(hour.startDay).toBeCloseTo(20785.5, 9);
    expect(hour.endDay - hour.startDay).toBeCloseTo(1 / 24, 9);
    expect(placeholderRange(day, dateSource, TIMELINE_SCALES.hours)).toEqual({ startDay: 20785, endDay: 20786 });
  });

  it("spans a drag in either direction", () => {
    expect(dragCreateRange(20790.2, 20787.7, dateSource, TIMELINE_SCALES.month)).toEqual({
      startDay: 20787,
      endDay: 20791,
    });
    const range = dragCreateRange(20785.51, 20785.74, timeSource, TIMELINE_SCALES.hours);
    expect(range.startDay).toBeCloseTo(20785.5, 9);
    expect(range.endDay).toBeCloseTo(20785.75, 9);
  });
});
