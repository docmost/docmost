import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IBaseProperty, IBaseRow, RelationPreview } from "@/ee/base/types/base.types";
import type { TimelineDateSource } from "@/ee/base/services/timeline-adapter";

const calls = vi.hoisted(() => ({ ranges: 0, loops: 0 }));

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("@/ee/base/services/base-relation-service", () => ({ listRelationRows: vi.fn() }));
vi.mock("@/ee/base/services/timeline-adapter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ee/base/services/timeline-adapter")>();
  return {
    ...actual,
    readTimelineRange: (...args: Parameters<typeof actual.readTimelineRange>) => {
      calls.ranges += 1;
      return actual.readTimelineRange(...args);
    },
  };
});
vi.mock("@/ee/base/services/timeline-dependencies", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ee/base/services/timeline-dependencies")>();
  return {
    ...actual,
    findLoopEdges: (...args: Parameters<typeof actual.findLoopEdges>) => {
      calls.loops += 1;
      return actual.findLoopEdges(...args);
    },
  };
});

import { ymdToDay } from "@/ee/base/services/timeline-scale";
import { useTimelineDependencies } from "./use-timeline-dependencies";

const ORIGIN = ymdToDay("2026-11-01");
const dayToX = (day: number) => (day - ORIGIN) * 40;
const due = {
  id: "due",
  pageId: "base-1",
  name: "Due",
  type: "date",
  position: "a1",
  typeOptions: {},
  isPrimary: false,
} as unknown as IBaseProperty;
const source: TimelineDateSource = { start: due };
const blockedBy = {
  id: "blockedBy",
  pageId: "base-1",
  name: "Blocked by",
  type: "relation",
  position: "a2",
  typeOptions: {
    relationId: "rel-1",
    targetBaseId: "base-1",
    direction: "source",
    inversePropertyId: "blocking",
    allowMultiple: true,
  },
  isPrimary: false,
} as unknown as IBaseProperty;

const id = (i: number) => `r${i}`;
const ymd = (day: number) => new Date(Date.UTC(2026, 10, 1 + day)).toISOString().slice(0, 10);
const preview = (indexes: number[]): RelationPreview => ({
  count: indexes.length,
  rows: indexes.map((i) => ({ id: id(i), title: `Task ${i}` })),
});
// each row waits on the one before it
const chain = (count: number) =>
  Array.from(
    { length: count },
    (_, i) =>
      ({
        id: id(i),
        pageId: "base-1",
        position: id(i),
        cells: { due: { start: ymd(i), end: ymd(i) } },
        relations: {
          blockedBy: preview(i > 0 ? [i - 1] : []),
          blocking: preview(i < count - 1 ? [i + 1] : []),
        },
      }) as unknown as IBaseRow,
  );
const moved = (row: IBaseRow, day: number) =>
  ({ ...row, cells: { ...row.cells, due: { start: ymd(day), end: ymd(day) } } }) as IBaseRow;

function mount(rows: IBaseRow[]) {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  return renderHook(
    ({ rows: current }: { rows: IBaseRow[] }) =>
      useTimelineDependencies({
        rows: current,
        firstIndex: 0,
        lastIndex: 20,
        source,
        timeZone: "UTC",
        dayToX,
        property: blockedBy,
        pageId: "base-1",
        preview: null,
      }),
    { wrapper, initialProps: { rows } },
  );
}

beforeEach(() => {
  calls.ranges = 0;
  calls.loops = 0;
});

describe("useTimelineDependencies", () => {
  it("re-reads only the patched row's dates when the cache patches one row", () => {
    const rows = chain(200);
    const hook = mount(rows);
    calls.ranges = 0;

    const patched = rows.slice();
    patched[10] = moved(rows[10], 15);
    hook.rerender({ rows: patched });

    expect(calls.ranges).toBe(1);
    expect(hook.result.current!.bars.find((bar) => bar.rowId === id(10))!.x).toBe(dayToX(ORIGIN + 15));
    expect(hook.result.current!.arrows.find((arrow) => arrow.key === `${id(10)}:${id(11)}`)!.late).toBe(true);
  });

  it("reads only the new rows' dates when a page loads", () => {
    const rows = chain(200);
    const hook = mount(rows.slice(0, 100));
    calls.ranges = 0;

    hook.rerender({ rows });

    expect(calls.ranges).toBe(100);
  });

  it("skips loop detection while patches leave the links alone and runs it when a link changes", () => {
    const rows = chain(200);
    const hook = mount(rows);
    calls.loops = 0;

    const patched = rows.slice();
    patched[10] = moved(rows[10], 15);
    hook.rerender({ rows: patched });
    hook.rerender({ rows: patched.slice() });
    expect(calls.loops).toBe(0);

    const looped = patched.slice();
    looped[5] = {
      ...rows[5],
      relations: { ...rows[5].relations, blockedBy: preview([4, 7]) },
    } as IBaseRow;
    hook.rerender({ rows: looped });
    expect(calls.loops).toBe(1);
    expect(hook.result.current!.arrows.find((arrow) => arrow.key === `${id(7)}:${id(5)}`)!.late).toBe(true);
    expect(hook.result.current!.arrows.find((arrow) => arrow.key === `${id(5)}:${id(6)}`)!.late).toBe(true);
  });
});
