import { describe, expect, it } from "vitest";
import type { IBaseRow, RelationPreview } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import { TIMELINE_ROW_HEIGHT } from "@/ee/base/components/timeline/timeline.constants";
import {
  arrowPath,
  collectDependencyEdges,
  findLoopEdges,
  indexDependencyEdges,
  layoutDependencies,
  rowsWithMoreLinks,
  stubShape,
  type TimelineDependencyEdge,
} from "./timeline-dependencies";

const ROW = TIMELINE_ROW_HEIGHT;
const centre = (index: number) => index * ROW + ROW / 2;

const preview = (ids: string[], count = ids.length): RelationPreview => ({
  count,
  rows: ids.map((id) => ({ id, title: `Task ${id}` })),
});
const row = (id: string, relations: Record<string, RelationPreview> = {}) =>
  ({ id, cells: {}, relations }) as unknown as IBaseRow;
const edge = (blockerId: string, waitingId: string): TimelineDependencyEdge => ({ blockerId, waitingId });
const points = (d: string) => {
  const numbers = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({ x: numbers[2 * i], y: numbers[2 * i + 1] }));
};
const range = (startDay: number, endDay: number): TimelineRange => ({ startDay, endDay });

type Placed = Record<string, [index: number, range: TimelineRange | null]>;

// counts single reads and whole-map reads (iterating, as a copy does)
class WatchedMap<K, V> extends Map<K, V> {
  gets = 0;
  scans = 0;
  get(key: K) {
    this.gets += 1;
    return super.get(key);
  }
  forEach(...args: Parameters<Map<K, V>["forEach"]>) {
    this.scans += 1;
    super.forEach(...args);
  }
  entries() {
    this.scans += 1;
    return super.entries();
  }
  keys() {
    this.scans += 1;
    return super.keys();
  }
  values() {
    this.scans += 1;
    return super.values();
  }
  [Symbol.iterator]() {
    this.scans += 1;
    return super[Symbol.iterator]();
  }
}

function placedMaps(placed: Placed) {
  const entries = Object.entries(placed);
  return {
    indexById: new WatchedMap(entries.map(([id, [index]]) => [id, index])),
    ranges: new WatchedMap(entries.map(([id, [, dates]]) => [id, dates])),
  };
}

function layout(
  edges: TimelineDependencyEdge[],
  placed: Placed,
  window: [number, number] = [0, 20],
  loopEdges: ReadonlySet<string> = new Set(),
  preview: { rowId: string; range: TimelineRange } | null = null,
) {
  const { indexById, ranges } = placedMaps(placed);
  return layoutDependencies({
    index: indexDependencyEdges(edges, indexById, ranges),
    ranges,
    preview,
    titles: new Map(["A", "B", "C", "W", "X", "Y"].map((id) => [id, `Task ${id}`])),
    firstIndex: window[0],
    lastIndex: window[1],
    dayToX: (day) => day * 10,
    loopEdges,
  });
}

describe("collectDependencyEdges", () => {
  it("reads waiting-on links from the property and waiting links from its inverse, once each", () => {
    const rows = [
      row("A", { blockedBy: preview(["B"]), blocking: preview(["C"]) }),
      row("B", { blocking: preview(["A"]) }),
      row("C", { blockedBy: preview(["A"]) }),
    ];
    expect(collectDependencyEdges(rows, "blockedBy", "blocking")).toEqual([edge("B", "A"), edge("A", "C")]);
  });

  it("uses a row's full list in place of its preview", () => {
    const rows = [row("A", { blockedBy: preview(["B"], 3) }), row("D", { blockedBy: preview(["A"]) })];
    const fullLists = new Map([["A", ["B", "C", "E"]]]);
    expect(collectDependencyEdges(rows, "blockedBy", null, fullLists)).toEqual([
      edge("B", "A"),
      edge("C", "A"),
      edge("E", "A"),
      edge("A", "D"),
    ]);
  });

  it("reads the target side the same way when the view waits on it", () => {
    const rows = [row("A", { blocking: preview(["B"]), blockedBy: preview(["C"]) })];
    expect(collectDependencyEdges(rows, "blocking", "blockedBy")).toEqual([edge("B", "A"), edge("A", "C")]);
    expect(collectDependencyEdges(rows, "blocking", null)).toEqual([edge("B", "A")]);
  });

  it("finds the rows whose links don't all fit in their preview", () => {
    const rows = [row("A", { blockedBy: preview(["B"], 12) }), row("B", { blockedBy: preview(["C"]) }), row("C")];
    expect(rowsWithMoreLinks(rows, "blockedBy")).toEqual(["A"]);
  });
});

describe("findLoopEdges", () => {
  it("marks the links of tasks that wait on each other", () => {
    expect(findLoopEdges([edge("A", "B"), edge("B", "A")])).toEqual(new Set(["A:B", "B:A"]));
  });

  it("leaves a chain unmarked", () => {
    expect(findLoopEdges([edge("A", "B"), edge("B", "C")])).toEqual(new Set());
  });

  it("marks only the loop when a chain leaves it", () => {
    const edges = [edge("A", "B"), edge("B", "A"), edge("B", "C"), edge("C", "D"), edge("D", "D")];
    expect(findLoopEdges(edges)).toEqual(new Set(["A:B", "B:A", "D:D"]));
  });
});

describe("arrowPath", () => {
  it("runs out from the blocker's end, along to the waiting row and into its start", () => {
    const from = { x: 100, y: centre(0) };
    const to = { x: 200, y: centre(2) };
    const path = points(arrowPath(from, to));
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual(to);
    expect(Math.min(...path.map((p) => p.x))).toBe(from.x);
    expect(Math.max(...path.map((p) => p.x))).toBe(to.x);
  });

  it("goes around when the waiting task starts too close to or before its blocker's end", () => {
    const from = { x: 200, y: centre(0) };
    const to = { x: 150, y: centre(2) };
    const path = points(arrowPath(from, to));
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual(to);
    expect(Math.max(...path.map((p) => p.x))).toBe(from.x + 8);
    expect(Math.min(...path.map((p) => p.x))).toBe(to.x - 8);
    expect(path.map((p) => p.y)).toContain(to.y - ROW / 2);

    const heights = (x: number) => points(arrowPath(from, { x, y: centre(2) })).map((p) => p.y);
    expect(heights(from.x + 15)).toContain(to.y - ROW / 2);
    expect(heights(from.x + 16)).not.toContain(to.y - ROW / 2);
  });
});

describe("stubShape", () => {
  it("keeps a stub's hit area beside its bar, reaching towards the other task", () => {
    const end = stubShape(2, 100, "end", "down").area;
    expect(end.x).toBe(100);
    expect(end.y + end.height).toBe(3 * ROW);

    const start = stubShape(2, 100, "start", "up").area;
    expect(start.x + start.width).toBe(100);
    expect(start.y).toBe(2 * ROW);
  });
});

describe("layoutDependencies", () => {
  it("draws an arrow between two loaded rows in the window", () => {
    const result = layout([edge("A", "B")], { A: [0, range(0, 5)], B: [2, range(7, 9)] });
    expect(result.arrows).toEqual([
      {
        key: "A:B",
        blockerId: "A",
        waitingId: "B",
        late: false,
        d: arrowPath({ x: 50, y: centre(0) }, { x: 70, y: centre(2) }),
      },
    ]);
    expect(result.trunks).toEqual([]);
    expect(result.stubs).toEqual([]);
  });

  it("bundles 500 links from one blocker to rows outside the window into one trunk", () => {
    const placed: Placed = { A: [0, range(0, 5)] };
    const edges = Array.from({ length: 500 }, (_, i) => {
      placed[`W${i}`] = [100 + i, range(6, 8)];
      return edge("A", `W${i}`);
    });
    const result = layout(edges, placed, [0, 20]);
    expect(result.arrows).toEqual([]);
    expect(result.stubs).toEqual([]);
    expect(result.trunks).toHaveLength(1);
    const trunk = points(result.trunks[0].d);
    expect(trunk[0]).toEqual({ x: 50, y: centre(0) });
    expect(trunk[trunk.length - 1]).toEqual({ x: 58, y: 21 * ROW });
  });

  it("draws arrows into the waiting rows in the window and one trunk through it", () => {
    const placed: Placed = { A: [0, range(0, 5)] };
    const edges = Array.from({ length: 500 }, (_, i) => {
      placed[`W${i}`] = [100 + i, range(6, 8)];
      return edge("A", `W${i}`);
    });
    const result = layout(edges, placed, [300, 320]);
    expect(result.arrows.map((arrow) => arrow.waitingId)).toEqual(
      Array.from({ length: 21 }, (_, i) => `W${200 + i}`),
    );
    expect(result.trunks).toEqual([{ key: "A", d: `M58 ${300 * ROW}L58 ${321 * ROW}` }]);
  });

  it("stubs an end that isn't loaded or has no dates with the other task's title", () => {
    const result = layout([edge("X", "W"), edge("B", "Y"), edge("B", "C")], {
      W: [3, range(3, 4)],
      B: [2, range(0, 2)],
      Y: [1, null],
    });
    expect(result.arrows).toEqual([]);
    expect(result.stubs.map(({ key, rowId, side, direction, title }) => ({ key, rowId, side, direction, title }))).toEqual([
      { key: "B:Y", rowId: "B", side: "end", direction: "up", title: "Task Y" },
      { key: "B:C", rowId: "B", side: "end", direction: "down", title: "Task C" },
      { key: "X:W", rowId: "W", side: "start", direction: "down", title: "Task X" },
    ]);
    expect(result.stubs[2]).toMatchObject(stubShape(3, 30, "start", "down"));
  });

  it("marks an arrow late when the waiting task starts before its blocker ends", () => {
    const result = layout([edge("A", "B"), edge("A", "C")], {
      A: [0, range(0, 5)],
      B: [1, range(3, 6)],
      C: [2, range(5, 7)],
    });
    expect(result.arrows.map(({ key, late }) => ({ key, late }))).toEqual([
      { key: "A:B", late: true },
      { key: "A:C", late: false },
    ]);
  });

  it("marks an arrow late when its tasks wait on each other in a loop", () => {
    const edges = [edge("A", "B"), edge("B", "A")];
    const result = layout(edges, { A: [0, range(0, 5)], B: [1, range(7, 9)] }, [0, 20], findLoopEdges(edges));
    expect(result.arrows.map(({ key, late }) => ({ key, late }))).toEqual([
      { key: "B:A", late: true },
      { key: "A:B", late: true },
    ]);
  });

  it("lists the bars of the window's dated rows, at least 8 px wide", () => {
    const result = layout([], { A: [0, range(0, 5)], B: [1, range(7, 7.25)], C: [2, null], D: [30, range(1, 2)] });
    expect(result.bars).toEqual([
      { rowId: "A", x: 0, y: 4.5, width: 50, height: 28 },
      { rowId: "B", x: 70, y: ROW + 4.5, width: 8, height: 28 },
    ]);
  });

  it("applies the dragged row's preview without copying or changing the saved ranges", () => {
    const placed: Placed = { A: [0, range(0, 5)], B: [2, range(9, 11)] };
    const { indexById, ranges } = placedMaps(placed);
    const index = indexDependencyEdges([edge("A", "B")], indexById, ranges);
    ranges.scans = 0;

    const result = layoutDependencies({
      index,
      ranges,
      preview: { rowId: "A", range: range(2, 7) },
      titles: new Map(),
      firstIndex: 0,
      lastIndex: 20,
      dayToX: (day) => day * 10,
      loopEdges: new Set(),
    });
    expect(result.arrows[0].d).toBe(arrowPath({ x: 70, y: centre(0) }, { x: 90, y: centre(2) }));
    expect(result.bars[0]).toMatchObject({ x: 20, width: 50 });
    expect(ranges.scans).toBe(0);
    expect(ranges.get("A")).toEqual(range(0, 5));
  });

  it("only visits the links of rows in or crossing the window", () => {
    const placed: Placed = {};
    const edges: TimelineDependencyEdge[] = [];
    for (let i = 0; i < 20_000; i += 1) {
      placed[`R${i}`] = [i, range(i, i + 1)];
      if (i > 0) edges.push(edge(`R${i - 1}`, `R${i}`));
    }
    edges.push(edge("R0", "R19999"));
    const { indexById, ranges } = placedMaps(placed);
    const index = indexDependencyEdges(edges, indexById, ranges);
    for (const map of [indexById, ranges]) {
      map.gets = 0;
      map.scans = 0;
    }

    const result = layoutDependencies({
      index,
      ranges,
      titles: new Map(),
      firstIndex: 10_000,
      lastIndex: 10_020,
      dayToX: (day) => day * 10,
      loopEdges: new Set(),
    });
    expect(result.arrows).toHaveLength(21);
    expect(result.trunks.map((trunk) => trunk.key).sort()).toEqual(["R0", "R10020"]);
    expect(indexById.gets + ranges.gets).toBeLessThan(150);
    expect(indexById.scans + ranges.scans).toBe(0);
  });
});
