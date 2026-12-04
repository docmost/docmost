import type { IBaseRow, RelationPreview, RelationPreviewRow } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import {
  TIMELINE_BAR_HEIGHT,
  TIMELINE_ROW_HEIGHT,
} from "@/ee/base/components/timeline/timeline.constants";

const OUT_PX = 8;
const MIN_RUN_PX = 16;
const CORNER_RADIUS = 4;
const ARROWHEAD_PX = 4;
const STUB_PAD_PX = 4;
// matches the min-width of .bar
const BAR_MIN_WIDTH_PX = 8;

export type TimelineDependencyEdge = { blockerId: string; waitingId: string };

export type TimelineRangeLookup = { get(id: string): TimelineRange | null | undefined };

export type TimelineFullLists = ReadonlyMap<string, readonly RelationPreviewRow[]>;

export type TimelineDependencyRows = {
  rows: readonly IBaseRow[];
  fullLists: TimelineFullLists;
  indexById: ReadonlyMap<string, number>;
  dated: readonly boolean[];
  ranges: TimelineRangeLookup;
  edges: readonly TimelineDependencyEdge[];
  titles: ReadonlyMap<string, string>;
};

type RowLinks = { edges: readonly TimelineDependencyEdge[]; keys: readonly string[] };

type Point = { x: number; y: number };
type Rect = { x: number; y: number; width: number; height: number };
type StubSide = "start" | "end";
type StubDirection = "up" | "down";
type DependencySpan = { blockerId: string; index: number; top: number; bottom: number };

export type TimelineDependencyIndex = {
  indexById: ReadonlyMap<string, number>;
  rowIds: readonly string[];
  waitingLinks: readonly (readonly TimelineDependencyEdge[] | undefined)[];
  blockingLinks: readonly (readonly TimelineDependencyEdge[] | undefined)[];
  spanBuckets: readonly (readonly DependencySpan[] | undefined)[];
};

export type TimelineDependencyLayout = {
  arrows: { key: string; d: string; late: boolean; blockerId: string; waitingId: string }[];
  trunks: { key: string; d: string }[];
  stubs: {
    key: string;
    rowId: string;
    side: StubSide;
    direction: StubDirection;
    title: string;
    d: string;
    area: Rect;
  }[];
  bars: (Rect & { rowId: string })[];
};

type LayoutDependenciesArgs = {
  index: TimelineDependencyIndex;
  ranges: TimelineRangeLookup;
  preview?: { rowId: string; range: TimelineRange } | null;
  titles: ReadonlyMap<string, string>;
  firstIndex: number;
  lastIndex: number;
  dayToX: (day: number) => number;
  loopEdges: ReadonlySet<string>;
};

const NO_LINKS: readonly TimelineDependencyEdge[] = [];
const NO_TITLES: ReadonlyMap<string, string> = new Map();

const edgeKey = (blockerId: string, waitingId: string) => `${blockerId}:${waitingId}`;

const rowCentre = (index: number) => index * TIMELINE_ROW_HEIGHT + TIMELINE_ROW_HEIGHT / 2;

const stepTowards = (from: Point, to: Point, distance: number): Point => ({
  x: from.x + Math.sign(to.x - from.x) * distance,
  y: from.y + Math.sign(to.y - from.y) * distance,
});

const runLength = (a: Point, b: Point) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);

// points turn at right angles; each corner is rounded as far as its shorter run allows
function roundedPath(points: Point[]): string {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
    const radius = Math.min(CORNER_RADIUS, runLength(before, corner) / 2, runLength(corner, after) / 2);
    const entry = stepTowards(corner, before, radius);
    const exit = stepTowards(corner, after, radius);
    d += `L${entry.x} ${entry.y}Q${corner.x} ${corner.y} ${exit.x} ${exit.y}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last.x} ${last.y}`;
}

const arrowhead = (tip: Point) =>
  `L${tip.x - ARROWHEAD_PX} ${tip.y - ARROWHEAD_PX}M${tip.x - ARROWHEAD_PX} ${tip.y + ARROWHEAD_PX}L${tip.x} ${tip.y}`;

function readRowLinks(
  row: IBaseRow,
  propertyId: string,
  inversePropertyId: string | null,
  fullList: readonly RelationPreviewRow[] | undefined,
): RowLinks {
  const edges: TimelineDependencyEdge[] = [];
  const keys: string[] = [];
  const add = (blockerId: string, waitingId: string) => {
    edges.push({ blockerId, waitingId });
    keys.push(edgeKey(blockerId, waitingId));
  };
  (fullList ?? row.relations?.[propertyId]?.rows ?? []).forEach((blocker) => add(blocker.id, row.id));
  if (inversePropertyId) {
    row.relations?.[inversePropertyId]?.rows.forEach((waiting) => add(row.id, waiting.id));
  }
  return { edges, keys };
}

function cachedRowLinks(
  row: IBaseRow,
  propertyId: string,
  inversePropertyId: string | null,
  fullLists: TimelineFullLists | undefined,
  cache: WeakMap<IBaseRow, RowLinks> | undefined,
): RowLinks {
  const fullList = fullLists?.get(row.id);
  // a full list can change while its row stays the same object, so only preview links are cached
  if (fullList) return readRowLinks(row, propertyId, inversePropertyId, fullList);
  let links = cache?.get(row);
  if (!links) {
    links = readRowLinks(row, propertyId, inversePropertyId, undefined);
    cache?.set(row, links);
  }
  return links;
}

export function collectDependencyEdges(
  rows: readonly IBaseRow[],
  propertyId: string,
  inversePropertyId: string | null,
  fullLists?: TimelineFullLists,
  cache?: WeakMap<IBaseRow, RowLinks>,
): TimelineDependencyEdge[] {
  const edges: TimelineDependencyEdge[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const links = cachedRowLinks(row, propertyId, inversePropertyId, fullLists, cache);
    for (let i = 0; i < links.keys.length; i += 1) {
      if (seen.has(links.keys[i])) continue;
      seen.add(links.keys[i]);
      edges.push(links.edges[i]);
    }
  }
  return edges;
}

function collectDependencyTitles(
  rows: readonly IBaseRow[],
  propertyId: string,
  inversePropertyId: string | null,
  fullLists: TimelineFullLists,
): Map<string, string> {
  const titles = new Map<string, string>();
  const note = (linked: readonly RelationPreviewRow[] = []) =>
    linked.forEach(({ id, title }) => titles.set(id, title));
  for (const row of rows) {
    note(row.relations?.[propertyId]?.rows);
    if (inversePropertyId) note(row.relations?.[inversePropertyId]?.rows);
  }
  fullLists.forEach((list) => note(list));
  return titles;
}

const samePreview = (a: RelationPreview | undefined, b: RelationPreview | undefined) =>
  a === b ||
  (!!a &&
    !!b &&
    a.rows.length === b.rows.length &&
    a.rows.every((linked, i) => linked.id === b.rows[i].id && linked.title === b.rows[i].title));

const sameEdges = (a: readonly TimelineDependencyEdge[], b: readonly TimelineDependencyEdge[]) =>
  a.length === b.length &&
  a.every((edge, i) => edge.blockerId === b[i].blockerId && edge.waitingId === b[i].waitingId);

type DependencyRowsReaderOptions = {
  propertyId: string;
  inversePropertyId: string | null;
  readRange: (row: IBaseRow) => TimelineRange | null;
};

// Keep the lookup independent of the previous page used to build the new index.
function rowRangeLookup(
  rows: readonly IBaseRow[],
  indexById: ReadonlyMap<string, number>,
  rangeOf: DependencyRowsReaderOptions["readRange"],
): TimelineRangeLookup {
  return {
    get(id) {
      const index = indexById.get(id);
      return index === undefined ? undefined : rangeOf(rows[index]);
    },
  };
}

// Keeps each part as the same object until a change touches it, so work keyed on that part is skipped.
export function createDependencyRowsReader({
  propertyId,
  inversePropertyId,
  readRange,
}: DependencyRowsReaderOptions): (rows: readonly IBaseRow[], fullLists: TimelineFullLists) => TimelineDependencyRows {
  const rangeCache = new WeakMap<IBaseRow, TimelineRange | null>();
  const linkCache = new WeakMap<IBaseRow, RowLinks>();
  let last: TimelineDependencyRows | null = null;

  const rangeOf = (row: IBaseRow) => {
    let range = rangeCache.get(row);
    if (range === undefined) {
      range = readRange(row);
      rangeCache.set(row, range);
    }
    return range;
  };
  const hasDates = (row: IBaseRow) => rangeOf(row) !== null;
  const sameLinks = (row: IBaseRow, before: IBaseRow) =>
    samePreview(row.relations?.[propertyId], before.relations?.[propertyId]) &&
    (!inversePropertyId ||
      samePreview(row.relations?.[inversePropertyId], before.relations?.[inversePropertyId]));

  return (rows, fullLists) => {
    const prev = last;
    if (prev && prev.rows === rows && prev.fullLists === fullLists) return prev;
    const sameOrder =
      !!prev && prev.rows.length === rows.length && rows.every((row, i) => row.id === prev.rows[i].id);
    // a page load keeps every earlier row object and adds rows after them
    const appended =
      !sameOrder &&
      !!prev &&
      prev.fullLists === fullLists &&
      rows.length > prev.rows.length &&
      prev.rows.every((row, i) => rows[i] === row);

    let linksChanged = !sameOrder || prev.fullLists !== fullLists;
    let flipped: boolean[] | null = null;
    if (sameOrder) {
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const before = prev.rows[i];
        if (row === before) continue;
        if (!linksChanged && !sameLinks(row, before)) linksChanged = true;
        const dates = hasDates(row);
        if (dates !== prev.dated[i]) (flipped ??= prev.dated.slice())[i] = dates;
      }
    }
    const indexById = sameOrder ? prev.indexById : new Map(rows.map((row, index) => [row.id, index]));
    const added = appended ? rows.slice(prev.rows.length) : [];
    const dated = sameOrder
      ? (flipped ?? prev.dated)
      : appended
        ? prev.dated.concat(added.map(hasDates))
        : rows.map(hasDates);

    let edges = prev?.edges ?? NO_LINKS;
    let titles = prev?.titles ?? NO_TITLES;
    if (appended) {
      // an earlier row lists a link only as its waiting task or its blocker
      const listedBefore = (edge: TimelineDependencyEdge, key: string) =>
        [edge.blockerId, edge.waitingId].some((id) => {
          const index = indexById.get(id);
          return (
            index !== undefined &&
            index < prev.rows.length &&
            cachedRowLinks(rows[index], propertyId, inversePropertyId, fullLists, linkCache).keys.includes(key)
          );
        });
      const newEdges: TimelineDependencyEdge[] = [];
      const seen = new Set<string>();
      for (const row of added) {
        const links = cachedRowLinks(row, propertyId, inversePropertyId, fullLists, linkCache);
        links.keys.forEach((key, i) => {
          if (seen.has(key) || listedBefore(links.edges[i], key)) return;
          seen.add(key);
          newEdges.push(links.edges[i]);
        });
      }
      if (newEdges.length > 0) edges = prev.edges.concat(newEdges);
      titles = collectDependencyTitles(rows, propertyId, inversePropertyId, fullLists);
    } else if (linksChanged) {
      const collected = collectDependencyEdges(rows, propertyId, inversePropertyId, fullLists, linkCache);
      edges = prev && sameEdges(collected, prev.edges) ? prev.edges : collected;
      titles = collectDependencyTitles(rows, propertyId, inversePropertyId, fullLists);
    }
    const ranges = rowRangeLookup(rows, indexById, rangeOf);
    last = { rows, fullLists, indexById, dated, ranges, edges, titles };
    return last;
  };
}

export function rowsWithMoreLinks(rows: IBaseRow[], propertyId: string): string[] {
  return rows.flatMap((row) => {
    const preview = row.relations?.[propertyId];
    return preview && preview.count > preview.rows.length ? [row.id] : [];
  });
}

export function findLoopEdges(edges: readonly TimelineDependencyEdge[]): Set<string> {
  // tasks get numbers so the search below runs on typed arrays instead of maps
  const numbers = new Map<string, number>();
  const numberOf = (id: string) => {
    let n = numbers.get(id);
    if (n === undefined) {
      n = numbers.size;
      numbers.set(id, n);
    }
    return n;
  };
  const from = new Int32Array(edges.length);
  const to = new Int32Array(edges.length);
  edges.forEach(({ blockerId, waitingId }, i) => {
    from[i] = numberOf(blockerId);
    to[i] = numberOf(waitingId);
  });
  const count = numbers.size;
  // the tasks waiting on task n sit in waiting[first[n]] up to waiting[first[n + 1] - 1]
  const first = new Int32Array(count + 1);
  for (let i = 0; i < edges.length; i += 1) first[from[i] + 1] += 1;
  for (let n = 0; n < count; n += 1) first[n + 1] += first[n];
  const waiting = new Int32Array(edges.length);
  const filled = first.slice(0, count);
  for (let i = 0; i < edges.length; i += 1) waiting[filled[from[i]]++] = to[i];

  // Tarjan's strongly connected components, iterative so a long chain can't overflow the stack
  const order = new Int32Array(count).fill(-1);
  const low = new Int32Array(count);
  const component = new Int32Array(count).fill(-1);
  const next = new Int32Array(count);
  const unassigned = new Int32Array(count);
  const path = new Int32Array(count);
  let unassignedSize = 0;
  let visited = 0;
  let components = 0;
  const visit = (n: number) => {
    order[n] = visited;
    low[n] = visited;
    visited += 1;
    next[n] = first[n];
    unassigned[unassignedSize] = n;
    unassignedSize += 1;
  };

  for (let root = 0; root < count; root += 1) {
    if (order[root] !== -1) continue;
    visit(root);
    path[0] = root;
    let pathSize = 1;
    while (pathSize > 0) {
      const n = path[pathSize - 1];
      if (next[n] < first[n + 1]) {
        const target = waiting[next[n]];
        next[n] += 1;
        if (order[target] === -1) {
          visit(target);
          path[pathSize] = target;
          pathSize += 1;
        } else if (component[target] === -1) low[n] = Math.min(low[n], order[target]);
        continue;
      }
      pathSize -= 1;
      if (pathSize > 0) low[path[pathSize - 1]] = Math.min(low[path[pathSize - 1]], low[n]);
      if (low[n] !== order[n]) continue;
      let member: number;
      do {
        unassignedSize -= 1;
        member = unassigned[unassignedSize];
        component[member] = components;
      } while (member !== n);
      components += 1;
    }
  }

  const loopEdges = new Set<string>();
  edges.forEach(({ blockerId, waitingId }, i) => {
    if (component[from[i]] === component[to[i]]) loopEdges.add(edgeKey(blockerId, waitingId));
  });
  return loopEdges;
}

export function arrowPath(from: Point, to: Point): string {
  const outX = from.x + OUT_PX;
  const tip = { x: to.x - 2, y: to.y };
  if (to.x >= from.x + MIN_RUN_PX) {
    return roundedPath([from, { x: outX, y: from.y }, { x: outX, y: to.y }, tip]) + arrowhead(tip);
  }
  const boundaryY = to.y + (to.y < from.y ? 1 : -1) * (TIMELINE_ROW_HEIGHT / 2);
  const backX = to.x - OUT_PX;
  return (
    roundedPath([
      from,
      { x: outX, y: from.y },
      { x: outX, y: boundaryY },
      { x: backX, y: boundaryY },
      { x: backX, y: to.y },
      tip,
    ]) + arrowhead(tip)
  );
}

// the hit area sits beside the bar, never over it, so the bar's resize handle stays reachable
export function stubShape(
  index: number,
  x: number,
  side: StubSide,
  direction: StubDirection,
): { d: string; area: Rect } {
  const y = rowCentre(index);
  const towardsY = y + (direction === "up" ? -1 : 1) * (TIMELINE_ROW_HEIGHT / 2);
  const area = {
    x: side === "end" ? x : x - OUT_PX - STUB_PAD_PX,
    y: direction === "up" ? towardsY : y - STUB_PAD_PX,
    width: OUT_PX + STUB_PAD_PX,
    height: TIMELINE_ROW_HEIGHT / 2 + STUB_PAD_PX,
  };
  if (side === "end") {
    return { d: roundedPath([{ x, y }, { x: x + OUT_PX, y }, { x: x + OUT_PX, y: towardsY }]), area };
  }
  const tip = { x, y };
  return {
    d: roundedPath([{ x: x - OUT_PX, y: towardsY }, { x: x - OUT_PX, y }, tip]) + arrowhead(tip),
    area,
  };
}

export function indexDependencyEdges(
  edges: readonly TimelineDependencyEdge[],
  indexById: ReadonlyMap<string, number>,
  dated: readonly boolean[],
): TimelineDependencyIndex {
  const rowIds: string[] = [];
  indexById.forEach((index, id) => {
    rowIds[index] = id;
  });
  const waitingLinks: TimelineDependencyEdge[][] = [];
  const blockingLinks: TimelineDependencyEdge[][] = [];
  const spans: DependencySpan[] = [];
  for (const edge of edges) {
    const blockerIndex = indexById.get(edge.blockerId);
    const waitingIndex = indexById.get(edge.waitingId);
    if (waitingIndex !== undefined) (waitingLinks[waitingIndex] ??= []).push(edge);
    if (blockerIndex !== undefined) (blockingLinks[blockerIndex] ??= []).push(edge);
    if (blockerIndex === undefined || waitingIndex === undefined) continue;
    if (!dated[blockerIndex] || !dated[waitingIndex]) continue;
    const span = spans[blockerIndex];
    if (span) {
      span.top = Math.min(span.top, waitingIndex);
      span.bottom = Math.max(span.bottom, waitingIndex);
    } else {
      spans[blockerIndex] = {
        blockerId: edge.blockerId,
        index: blockerIndex,
        top: Math.min(blockerIndex, waitingIndex),
        bottom: Math.max(blockerIndex, waitingIndex),
      };
    }
  }
  // blockers grouped by how many rows their links reach (log2), so a window only checks far-reaching ones
  const spanBuckets: DependencySpan[][] = [];
  spans.forEach((span) => {
    const length = span.bottom - span.top;
    if (length > 1) (spanBuckets[31 - Math.clz32(length)] ??= []).push(span);
  });
  return { indexById, rowIds, waitingLinks, blockingLinks, spanBuckets };
}

export function layoutDependencies({
  index,
  ranges,
  preview = null,
  titles,
  firstIndex,
  lastIndex,
  dayToX,
  loopEdges,
}: LayoutDependenciesArgs): TimelineDependencyLayout {
  const { indexById, rowIds, waitingLinks, blockingLinks, spanBuckets } = index;
  const layout: TimelineDependencyLayout = { arrows: [], trunks: [], stubs: [], bars: [] };
  const trunkReach = new Map<string, { up: boolean; down: boolean }>();
  const reach = (blockerId: string, up: boolean, down: boolean) => {
    const current = trunkReach.get(blockerId) ?? { up: false, down: false };
    trunkReach.set(blockerId, { up: current.up || up, down: current.down || down });
  };
  const rendered = (rowIndex: number | undefined) =>
    rowIndex !== undefined && rowIndex >= firstIndex && rowIndex <= lastIndex;
  const directionTo = (from: number, other: number | undefined): StubDirection =>
    other !== undefined && other < from ? "up" : "down";
  // a row that isn't loaded has no range; the dragged row reads its preview instead of a copied map
  const rangeOf = (id: string, rowIndex: number | undefined) =>
    rowIndex === undefined ? null : id === preview?.rowId ? preview.range : (ranges.get(id) ?? null);
  // a short bar draws at its minimum width, so links leave from where it ends on screen
  const barEndX = (range: TimelineRange) =>
    Math.max(dayToX(range.endDay), dayToX(range.startDay) + BAR_MIN_WIDTH_PX);
  const addStub = (
    stub: Omit<TimelineDependencyLayout["stubs"][number], "d" | "area">,
    rowIndex: number,
    x: number,
  ) => layout.stubs.push({ ...stub, ...stubShape(rowIndex, x, stub.side, stub.direction) });

  const windowEnd = Math.min(lastIndex, rowIds.length - 1);
  for (let rowIndex = Math.max(firstIndex, 0); rowIndex <= windowEnd; rowIndex += 1) {
    const rowId = rowIds[rowIndex];
    const range = rowId === undefined ? null : rangeOf(rowId, rowIndex);
    if (!range) continue;
    const startX = dayToX(range.startDay);
    const endX = barEndX(range);
    layout.bars.push({
      rowId,
      x: startX,
      y: rowIndex * TIMELINE_ROW_HEIGHT + (TIMELINE_ROW_HEIGHT - TIMELINE_BAR_HEIGHT) / 2,
      width: endX - startX,
      height: TIMELINE_BAR_HEIGHT,
    });

    // a link into a waiting row in the window is its own arrow, wherever its blocker sits
    for (const { blockerId } of waitingLinks[rowIndex] ?? NO_LINKS) {
      const blockerIndex = indexById.get(blockerId);
      const blockerRange = rangeOf(blockerId, blockerIndex);
      const key = edgeKey(blockerId, rowId);
      if (!blockerRange) {
        const direction = directionTo(rowIndex, blockerIndex);
        addStub({ key, rowId, side: "start", direction, title: titles.get(blockerId) ?? "" }, rowIndex, startX);
        continue;
      }
      layout.arrows.push({
        key,
        blockerId,
        waitingId: rowId,
        late: range.startDay < blockerRange.endDay || loopEdges.has(key),
        d: arrowPath(
          { x: barEndX(blockerRange), y: rowCentre(blockerIndex!) },
          { x: startX, y: rowCentre(rowIndex) },
        ),
      });
    }

    for (const { waitingId } of blockingLinks[rowIndex] ?? NO_LINKS) {
      const waitingIndex = indexById.get(waitingId);
      const waitingRange = rangeOf(waitingId, waitingIndex);
      if (!waitingRange) {
        const direction = directionTo(rowIndex, waitingIndex);
        const key = edgeKey(rowId, waitingId);
        addStub({ key, rowId, side: "end", direction, title: titles.get(waitingId) ?? "" }, rowIndex, endX);
      } else if (!rendered(waitingIndex)) {
        // links leaving the window share their blocker's trunk, so one task blocking thousands stays one path
        reach(rowId, waitingIndex! < firstIndex, waitingIndex! > lastIndex);
      }
    }
  }

  // a blocker outside the window whose links reach across it passes a trunk through; only far-reaching
  // blockers can, so buckets of links shorter than the window are skipped
  const windowLength = lastIndex - firstIndex + 1;
  for (let bucket = spanBuckets.length - 1; bucket >= 0 && 2 ** (bucket + 1) > windowLength + 1; bucket -= 1) {
    for (const span of spanBuckets[bucket] ?? []) {
      if (span.top < firstIndex && span.bottom > lastIndex && !rendered(span.index)) {
        reach(span.blockerId, true, true);
      }
    }
  }

  const top = firstIndex * TIMELINE_ROW_HEIGHT;
  const bottom = (lastIndex + 1) * TIMELINE_ROW_HEIGHT;
  for (const [blockerId, { up, down }] of trunkReach) {
    const blockerIndex = indexById.get(blockerId)!;
    const endX = barEndX(rangeOf(blockerId, blockerIndex)!);
    const outX = endX + OUT_PX;
    const y = rowCentre(blockerIndex);
    const through = `M${outX} ${top}L${outX} ${bottom}`;
    let d: string;
    if (!rendered(blockerIndex)) d = through;
    else if (up && down) d = `M${endX} ${y}L${outX} ${y}${through}`;
    else d = roundedPath([{ x: endX, y }, { x: outX, y }, { x: outX, y: up ? top : bottom }]);
    layout.trunks.push({ key: blockerId, d });
  }
  return layout;
}
