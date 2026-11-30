import { Session } from "node:inspector/promises";
import { setImmediate as nextTurn } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import type { IBaseRow, RelationPreview } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import { TIMELINE_ROW_HEIGHT } from "@/ee/base/components/timeline/timeline.constants";
import {
  arrowPath,
  collectDependencyEdges,
  createDependencyRowsReader,
  findLoopEdges,
  indexDependencyEdges,
  layoutDependencies,
  rowsWithMoreLinks,
  stubShape,
  type TimelineDependencyEdge,
  type TimelineDependencyRows,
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

type Rect = { x: number; y: number; width: number; height: number };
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
  const dated: boolean[] = [];
  entries.forEach(([, [index, dates]]) => {
    dated[index] = dates !== null;
  });
  return {
    indexById: new WatchedMap(entries.map(([id, [index]]) => [id, index])),
    ranges: new WatchedMap(entries.map(([id, [, dates]]) => [id, dates])),
    dated,
  };
}

function layout(
  edges: TimelineDependencyEdge[],
  placed: Placed,
  window: [number, number] = [0, 20],
  loopEdges: ReadonlySet<string> = new Set(),
  preview: { rowId: string; range: TimelineRange } | null = null,
) {
  const { indexById, ranges, dated } = placedMaps(placed);
  return layoutDependencies({
    index: indexDependencyEdges(edges, indexById, dated),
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
    const fullLists = new Map([["A", preview(["B", "C", "E"]).rows]]);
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

  it("marks exactly the links whose waiting task can reach their blocker", () => {
    let seed = 5;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let graph = 0; graph < 40; graph += 1) {
      const tasks = 3 + Math.floor(random() * 12);
      const edges = Array.from({ length: Math.floor(random() * tasks * 2) }, () =>
        edge(`T${Math.floor(random() * tasks)}`, `T${Math.floor(random() * tasks)}`),
      );
      const reaches = (from: string, target: string) => {
        const seen = new Set([from]);
        const stack = [from];
        while (stack.length > 0) {
          const id = stack.pop()!;
          if (id === target) return true;
          for (const next of edges) {
            if (next.blockerId === id && !seen.has(next.waitingId)) {
              seen.add(next.waitingId);
              stack.push(next.waitingId);
            }
          }
        }
        return false;
      };
      const expected = new Set(
        edges.filter(({ blockerId, waitingId }) => reaches(waitingId, blockerId)).map((e) => `${e.blockerId}:${e.waitingId}`),
      );
      expect(findLoopEdges(edges)).toEqual(expected);
    }
  });

  it("handles a chain of 50,000 tasks without running out of stack", () => {
    const edges = Array.from({ length: 50_000 }, (_, i) => edge(`T${i}`, `T${i + 1}`));
    expect(findLoopEdges(edges).size).toBe(0);
    expect(findLoopEdges([...edges, edge("T50000", "T0")]).size).toBe(50_001);
  });
});

describe("arrowPath", () => {
  it("runs from the blocker's end to just outside the waiting bar", () => {
    const from = { x: 100, y: centre(0) };
    const to = { x: 200, y: centre(2) };
    const path = points(arrowPath(from, to));
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual({ x: to.x - 2, y: to.y });
    expect(Math.min(...path.map((p) => p.x))).toBe(from.x);
    expect(Math.max(...path.map((p) => p.x))).toBe(to.x - 2);
  });

  it("goes around when the waiting task starts too close to or before its blocker's end", () => {
    const from = { x: 200, y: centre(0) };
    const to = { x: 150, y: centre(2) };
    const path = points(arrowPath(from, to));
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual({ x: to.x - 2, y: to.y });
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

  it("starts links at the drawn end of a bar shown at its 8 px minimum and puts no stub over a bar", () => {
    const result = layout([edge("A", "B"), edge("A", "Y"), edge("A", "W"), edge("X", "C")], {
      A: [0, range(5, 5.3)],
      Y: [1, null],
      B: [2, range(9, 11)],
      C: [3, range(20, 20.2)],
      W: [100, range(12, 13)],
    });
    const overlaps = (a: Rect, b: Rect) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(result.bars[0]).toMatchObject({ rowId: "A", x: 50, width: 8 });
    expect(result.stubs.map((stub) => stub.key)).toEqual(["A:Y", "X:C"]);
    expect(result.stubs.filter((stub) => result.bars.some((bar) => overlaps(stub.area, bar)))).toEqual([]);
    expect(result.stubs[0]).toMatchObject(stubShape(0, 58, "end", "down"));
    expect(result.arrows[0].d).toBe(arrowPath({ x: 58, y: centre(0) }, { x: 90, y: centre(2) }));
    expect(points(result.trunks[0].d)[0]).toEqual({ x: 58, y: centre(0) });
  });

  it("applies the dragged row's preview without copying or changing the saved ranges", () => {
    const placed: Placed = { A: [0, range(0, 5)], B: [2, range(9, 11)] };
    const { indexById, ranges, dated } = placedMaps(placed);
    const index = indexDependencyEdges([edge("A", "B")], indexById, dated);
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
    const { indexById, ranges, dated } = placedMaps(placed);
    const index = indexDependencyEdges(edges, indexById, dated);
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

describe("createDependencyRowsReader", () => {
  const options = {
    propertyId: "blockedBy",
    inversePropertyId: "blocking",
    readRange: (r: IBaseRow) => {
      const day = r.cells.day;
      return typeof day === "number" ? range(day, day + 1) : null;
    },
  };
  type TimelineFullListsForTest = Map<string, { id: string; title: string }[]>;
  const NO_FULL_LISTS: TimelineFullListsForTest = new Map();
  const task = (id: string, day: number | null, blockers: string[], waiting: string[]) =>
    ({ id, cells: { day }, relations: { blockedBy: preview(blockers), blocking: preview(waiting) } }) as unknown as IBaseRow;
  const withDay = (r: IBaseRow, day: number | null) => ({ ...r, cells: { ...r.cells, day } }) as IBaseRow;

  it("releases earlier page indexes while the current reader is still in use", async () => {
    const read = createDependencyRowsReader(options);
    const indexes: WeakRef<TimelineDependencyRows["indexById"]>[] = [];
    let rows: IBaseRow[] = [];
    for (let i = 0; i < 32; i++) {
      rows = [...rows, task(String(i), i, [], [])];
      indexes.push(new WeakRef(read(rows, NO_FULL_LISTS).indexById));
    }

    const inspector = new Session();
    inspector.connect();
    try {
      // WeakRef targets stay alive until the end of the turn that created them.
      await nextTurn();
      await inspector.post("HeapProfiler.collectGarbage");
      const current = read(rows, NO_FULL_LISTS);
      expect(indexes.pop()!.deref()).toBe(current.indexById);
      expect(current.ranges.get("31")).toEqual(range(31, 32));
      expect(indexes.filter((ref) => ref.deref() !== undefined)).toHaveLength(0);
    } finally {
      inspector.disconnect();
    }
  });

  it("returns the parts a date patch leaves alone as the same objects", () => {
    const read = createDependencyRowsReader(options);
    const rows = [task("A", 0, [], ["B"]), task("B", 2, ["A"], ["C"]), task("C", 4, ["B"], [])];
    const first = read(rows, NO_FULL_LISTS);

    const patched = [rows[0], withDay(rows[1], 3), rows[2]];
    const second = read(patched, NO_FULL_LISTS);
    expect(second.edges).toBe(first.edges);
    expect(second.titles).toBe(first.titles);
    expect(second.indexById).toBe(first.indexById);
    expect(second.dated).toBe(first.dated);
    expect(second.ranges.get("B")).toEqual(range(3, 4));

    const undated = [rows[0], withDay(rows[1], null), rows[2]];
    const third = read(undated, NO_FULL_LISTS);
    expect(third.dated).toEqual([true, false, true]);
    expect(third.edges).toBe(first.edges);

    const renamed = [
      ...undated.slice(0, 2),
      { ...rows[2], relations: { ...rows[2].relations, blockedBy: { count: 1, rows: [{ id: "B", title: "Build" }] } } } as IBaseRow,
    ];
    const fourth = read(renamed, NO_FULL_LISTS);
    expect(fourth.edges).toBe(first.edges);
    expect(fourth.titles.get("B")).toBe("Build");

    const loaded = [...renamed, task("D", 6, ["C"], [])];
    const fifth = read(loaded, NO_FULL_LISTS);
    expect(fifth.indexById).not.toBe(first.indexById);
    expect(fifth.edges).toContainEqual(edge("C", "D"));
  });

  it("reads the same as a fresh reader across patches, page loads, link edits, reorders and full lists", () => {
    let seed = 11;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const pick = (count: number) => Math.floor(random() * count);
    const TASKS = 90;
    const CAP = 3;
    // one set of links, shown from both sides like the server's previews, each side capped
    const links = new Set<string>();
    for (let i = 0; i < 160; i += 1) links.add(`T${pick(TASKS)}:T${pick(TASKS)}`);
    const linked = (id: string, side: 0 | 1) =>
      [...links].map((key) => key.split(":")).filter((pair) => pair[1 - side] === id).map((pair) => pair[side]);
    const toPreview = (ids: string[]): RelationPreview => ({
      count: ids.length,
      rows: ids.slice(0, CAP).map((other) => ({ id: other, title: `Task ${other}` })),
    });
    const days = new Map<string, number | null>();
    const build = (id: string) =>
      ({
        id,
        cells: { day: days.has(id) ? days.get(id) : pick(40) },
        relations: { blockedBy: toPreview(linked(id, 0)), blocking: toPreview(linked(id, 1)) },
      }) as unknown as IBaseRow;
    const universe = Array.from({ length: TASKS }, (_, i) => `T${i}`);
    let loaded = 30;
    let rows = universe.slice(0, loaded).map(build);
    let fullLists: TimelineFullListsForTest = NO_FULL_LISTS;
    const read = createDependencyRowsReader(options);
    const rebuildBoth = (key: string) => {
      const [blockerId, waitingId] = key.split(":");
      rows = rows.map((r) => (r.id === blockerId || r.id === waitingId ? build(r.id) : r));
    };

    for (let step = 0; step < 400; step += 1) {
      const at = pick(rows.length);
      switch (pick(9)) {
        case 0: {
          const next = rows.slice();
          days.set(next[at].id, random() < 0.2 ? null : pick(40));
          next[at] = withDay(next[at], days.get(next[at].id)!);
          rows = next;
          break;
        }
        case 1: {
          const count = Math.min(1 + pick(6), TASKS - loaded);
          rows = [...rows, ...universe.slice(loaded, loaded + count).map(build)];
          loaded += count;
          break;
        }
        case 2: {
          const key = `T${pick(TASKS)}:T${pick(TASKS)}`;
          links.add(key);
          rebuildBoth(key);
          break;
        }
        case 3: {
          const key = [...links][pick(links.size)];
          if (key) {
            links.delete(key);
            rebuildBoth(key);
          }
          break;
        }
        case 4: {
          const next = rows.slice();
          next.splice(at, 4, ...next.slice(at, at + 4).reverse());
          rows = next;
          break;
        }
        case 5: {
          rows = rows.filter((_, i) => i < at || i > at + pick(3));
          break;
        }
        case 6: {
          // a refresh after someone adds a row in the middle grows the list without keeping its front
          if (loaded < TASKS) {
            const next = rows.slice();
            next.splice(at, 0, build(universe[loaded]));
            if (random() < 0.5) next[0] = withDay(next[0], pick(40));
            rows = next;
            loaded += 1;
          }
          break;
        }
        case 7: {
          const crowded = rows.find((r) => (r.relations?.blockedBy?.count ?? 0) > CAP);
          fullLists = new Map(
            crowded && random() < 0.7
              ? [[crowded.id, linked(crowded.id, 0).map((other) => ({ id: other, title: `Task ${other}` }))]]
              : [],
          );
          break;
        }
        default:
          rows = rows.slice();
      }
      const got = read(rows, fullLists);
      const want = createDependencyRowsReader(options)(rows, fullLists);
      expect(got.edges).toEqual(want.edges);
      expect([...got.titles].sort()).toEqual([...want.titles].sort());
      expect([...got.indexById]).toEqual([...want.indexById]);
      expect(got.dated).toEqual(want.dated);
      for (const id of universe) expect(got.ranges.get(id)).toEqual(want.ranges.get(id));
    }
  });
});
