import { ceilDay, type TimelineRange } from "./range";

export type DependencyShiftMode = "overlap" | "keepGap";

export type DependencyLink = { blockerId: string; waitingId: string };

export type DependencyTaskRange = TimelineRange & { wholeDayShift?: boolean };

export type DependencyShiftInput = {
  movedId: string;
  before: TimelineRange | null;
  after: TimelineRange;
  ranges: ReadonlyMap<string, DependencyTaskRange | null>;
  links: readonly DependencyLink[];
  mode: DependencyShiftMode;
};

export type DependencyShiftResult = { loop: boolean; shifts: Map<string, TimelineRange> };

function shiftRange(range: DependencyTaskRange, delta: number): TimelineRange {
  const days = range.wholeDayShift ? ceilDay(delta) : delta;
  return { startDay: range.startDay + days, endDay: range.endDay + days };
}

// False when no waiting task can move, so callers can skip reading them.
export function canMoveWaitingTasks(
  mode: DependencyShiftMode,
  before: TimelineRange | null,
  after: TimelineRange,
): boolean {
  if (mode === "keepGap") return before !== null && after.endDay !== before.endDay;
  return before === null || after.endDay > before.endDay;
}

export function planDependencyShift(input: DependencyShiftInput): DependencyShiftResult {
  const { movedId, before, after, ranges, links, mode } = input;
  const shifts = new Map<string, TimelineRange>();
  if (!canMoveWaitingTasks(mode, before, after)) return { loop: false, shifts };

  const waitingByBlocker = new Map<string, string[]>();
  for (const { blockerId, waitingId } of links) {
    if (waitingId !== movedId && !ranges.get(waitingId)) continue;
    const list = waitingByBlocker.get(blockerId);
    if (list) list.push(waitingId);
    else waitingByBlocker.set(blockerId, [waitingId]);
  }

  const reachable = new Set<string>([movedId]);
  const stack = [movedId];
  while (stack.length > 0) {
    for (const next of waitingByBlocker.get(stack.pop()!) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        stack.push(next);
      }
    }
  }

  const inDegree = new Map<string, number>();
  for (const id of reachable) {
    for (const next of waitingByBlocker.get(id) ?? []) {
      inDegree.set(next, (inDegree.get(next) ?? 0) + 1);
    }
  }

  const order: string[] = [];
  const queue = inDegree.has(movedId) ? [] : [movedId];
  while (queue.length > 0) {
    const id = queue.pop()!;
    order.push(id);
    for (const next of waitingByBlocker.get(id) ?? []) {
      const left = inDegree.get(next)! - 1;
      inDegree.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  if (order.length < reachable.size) return { loop: true, shifts };

  if (mode === "keepGap") {
    const delta = after.endDay - before!.endDay;
    for (const id of order) {
      if (id === movedId) continue;
      const range = ranges.get(id)!;
      const shifted = shiftRange(range, delta);
      if (shifted.startDay !== range.startDay) shifts.set(id, shifted);
    }
    return { loop: false, shifts };
  }

  const movedEnd = new Map<string, number>([[movedId, after.endDay]]);
  const pushedTo = new Map<string, number>();
  for (const id of order) {
    if (id !== movedId) {
      const startDay = pushedTo.get(id);
      if (startDay === undefined) continue;
      const range = ranges.get(id)!;
      const shifted = shiftRange(range, startDay - range.startDay);
      shifts.set(id, shifted);
      movedEnd.set(id, shifted.endDay);
    }
    const blockerEnd = movedEnd.get(id)!;
    for (const next of waitingByBlocker.get(id) ?? []) {
      const range = ranges.get(next);
      if (!range || blockerEnd <= range.startDay) continue;
      if (blockerEnd > (pushedTo.get(next) ?? -Infinity)) pushedTo.set(next, blockerEnd);
    }
  }
  return { loop: false, shifts };
}
