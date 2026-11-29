import type { IBaseRow } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import { TIMELINE_ROW_HEIGHT } from "@/ee/base/components/timeline/timeline.constants";

const OUT_PX = 8;
const MIN_RUN_PX = 16;
const CORNER_RADIUS = 4;
const ARROWHEAD_PX = 4;
const STUB_PAD_PX = 4;

export type TimelineDependencyEdge = { blockerId: string; waitingId: string };

type Point = { x: number; y: number };
type StubSide = "start" | "end";
type StubDirection = "up" | "down";

export type TimelineDependencyLayout = {
  arrows: { key: string; d: string; late: boolean; blockerId: string; waitingId: string }[];
  trunks: { key: string; d: string }[];
  stubs: { key: string; rowId: string; side: StubSide; direction: StubDirection; title: string }[];
};

type LayoutDependenciesArgs = {
  edges: readonly TimelineDependencyEdge[];
  indexById: ReadonlyMap<string, number>;
  ranges: ReadonlyMap<string, TimelineRange | null>;
  titles: ReadonlyMap<string, string>;
  firstIndex: number;
  lastIndex: number;
  dayToX: (day: number) => number;
  loopEdges: ReadonlySet<string>;
};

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

export function collectDependencyEdges(
  rows: IBaseRow[],
  propertyId: string,
  inversePropertyId: string | null,
  fullLists?: ReadonlyMap<string, string[]>,
): TimelineDependencyEdge[] {
  const edges: TimelineDependencyEdge[] = [];
  const seen = new Set<string>();
  const add = (blockerId: string, waitingId: string) => {
    const key = edgeKey(blockerId, waitingId);
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ blockerId, waitingId });
  };
  for (const row of rows) {
    const fullList = fullLists?.get(row.id);
    if (fullList) fullList.forEach((blockerId) => add(blockerId, row.id));
    else row.relations?.[propertyId]?.rows.forEach((blocker) => add(blocker.id, row.id));
    if (inversePropertyId) {
      row.relations?.[inversePropertyId]?.rows.forEach((waiting) => add(row.id, waiting.id));
    }
  }
  return edges;
}

export function rowsWithMoreLinks(rows: IBaseRow[], propertyId: string): string[] {
  return rows.flatMap((row) => {
    const preview = row.relations?.[propertyId];
    return preview && preview.count > preview.rows.length ? [row.id] : [];
  });
}

export function findLoopEdges(edges: readonly TimelineDependencyEdge[]): Set<string> {
  const waitingOf = new Map<string, string[]>();
  for (const { blockerId, waitingId } of edges) {
    const list = waitingOf.get(blockerId);
    if (list) list.push(waitingId);
    else waitingOf.set(blockerId, [waitingId]);
  }

  // Tarjan's strongly connected components, iterative so a long chain can't overflow the stack
  const order = new Map<string, number>();
  const low = new Map<string, number>();
  const component = new Map<string, number>();
  const unassigned: string[] = [];
  let components = 0;

  for (const root of waitingOf.keys()) {
    if (order.has(root)) continue;
    const path: { id: string; next: number }[] = [];
    const visit = (id: string) => {
      const position = order.size;
      order.set(id, position);
      low.set(id, position);
      unassigned.push(id);
      path.push({ id, next: 0 });
    };
    visit(root);
    while (path.length > 0) {
      const frame = path[path.length - 1];
      const targets = waitingOf.get(frame.id) ?? [];
      if (frame.next < targets.length) {
        const target = targets[frame.next];
        frame.next += 1;
        if (!order.has(target)) visit(target);
        else if (!component.has(target)) low.set(frame.id, Math.min(low.get(frame.id)!, order.get(target)!));
        continue;
      }
      path.pop();
      const parent = path[path.length - 1];
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(frame.id)!));
      if (low.get(frame.id) !== order.get(frame.id)) continue;
      let member: string;
      do {
        member = unassigned.pop()!;
        component.set(member, components);
      } while (member !== frame.id);
      components += 1;
    }
  }

  const loopEdges = new Set<string>();
  for (const { blockerId, waitingId } of edges) {
    if (component.get(blockerId) === component.get(waitingId)) loopEdges.add(edgeKey(blockerId, waitingId));
  }
  return loopEdges;
}

export function arrowPath(from: Point, to: Point): string {
  const outX = from.x + OUT_PX;
  if (to.x >= from.x + MIN_RUN_PX) {
    return roundedPath([from, { x: outX, y: from.y }, { x: outX, y: to.y }, to]) + arrowhead(to);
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
      to,
    ]) + arrowhead(to)
  );
}

// the hit area sits beside the bar, never over it, so the bar's resize handle stays reachable
export function stubShape(
  index: number,
  x: number,
  side: StubSide,
  direction: StubDirection,
): { d: string; area: { x: number; y: number; width: number; height: number } } {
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

export function layoutDependencies({
  edges,
  indexById,
  ranges,
  titles,
  firstIndex,
  lastIndex,
  dayToX,
  loopEdges,
}: LayoutDependenciesArgs): TimelineDependencyLayout {
  const layout: TimelineDependencyLayout = { arrows: [], trunks: [], stubs: [] };
  const trunkReach = new Map<string, { up: boolean; down: boolean }>();
  const reach = (blockerId: string, up: boolean, down: boolean) => {
    const current = trunkReach.get(blockerId) ?? { up: false, down: false };
    trunkReach.set(blockerId, { up: current.up || up, down: current.down || down });
  };
  const rendered = (index: number | undefined) =>
    index !== undefined && index >= firstIndex && index <= lastIndex;
  const directionTo = (from: number, other: number | undefined): StubDirection =>
    other !== undefined && other < from ? "up" : "down";

  for (const { blockerId, waitingId } of edges) {
    const key = edgeKey(blockerId, waitingId);
    const blockerIndex = indexById.get(blockerId);
    const waitingIndex = indexById.get(waitingId);
    const blockerRange = blockerIndex === undefined ? null : (ranges.get(blockerId) ?? null);
    const waitingRange = waitingIndex === undefined ? null : (ranges.get(waitingId) ?? null);
    const blockerShown = rendered(blockerIndex);
    const waitingShown = rendered(waitingIndex);

    // a link into a waiting row in the window is its own arrow, wherever its blocker sits
    if (waitingShown && waitingRange && blockerRange) {
      layout.arrows.push({
        key,
        blockerId,
        waitingId,
        late: waitingRange.startDay < blockerRange.endDay || loopEdges.has(key),
        d: arrowPath(
          { x: dayToX(blockerRange.endDay), y: rowCentre(blockerIndex!) },
          { x: dayToX(waitingRange.startDay), y: rowCentre(waitingIndex!) },
        ),
      });
    } else if (blockerShown && blockerRange && waitingRange) {
      // links leaving the window share their blocker's trunk, so one task blocking thousands stays one path
      reach(blockerId, waitingIndex! < firstIndex, waitingIndex! > lastIndex);
    } else if (blockerRange && waitingRange) {
      // both ends lie outside the window; a link from one side to the other passes through it
      const passesThrough = (blockerIndex! < firstIndex) !== (waitingIndex! < firstIndex);
      if (passesThrough) reach(blockerId, true, true);
    } else if (waitingShown && waitingRange) {
      layout.stubs.push({
        key,
        rowId: waitingId,
        side: "start",
        direction: directionTo(waitingIndex!, blockerIndex),
        title: titles.get(blockerId) ?? "",
      });
    } else if (blockerShown && blockerRange) {
      layout.stubs.push({
        key,
        rowId: blockerId,
        side: "end",
        direction: directionTo(blockerIndex!, waitingIndex),
        title: titles.get(waitingId) ?? "",
      });
    }
  }

  const top = firstIndex * TIMELINE_ROW_HEIGHT;
  const bottom = (lastIndex + 1) * TIMELINE_ROW_HEIGHT;
  for (const [blockerId, { up, down }] of trunkReach) {
    const index = indexById.get(blockerId)!;
    const endX = dayToX(ranges.get(blockerId)!.endDay);
    const outX = endX + OUT_PX;
    const y = rowCentre(index);
    const through = `M${outX} ${top}L${outX} ${bottom}`;
    let d: string;
    if (!rendered(index)) d = through;
    else if (up && down) d = `M${endX} ${y}L${outX} ${y}${through}`;
    else d = roundedPath([{ x: endX, y }, { x: outX, y }, { x: outX, y: up ? top : bottom }]);
    layout.trunks.push({ key: blockerId, d });
  }
  return layout;
}
