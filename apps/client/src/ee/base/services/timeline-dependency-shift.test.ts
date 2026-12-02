import { describe, expect, it } from "vitest";
import { canMoveWaitingTasks, planDependencyShift, type TimelineRange } from "@docmost/base-formula/client";

const r = (startDay: number, endDay: number): TimelineRange => ({ startDay, endDay });
const link = (blockerId: string, waitingId: string) => ({ blockerId, waitingId });
const plan = (mode: "overlap" | "keepGap", ranges: Record<string, TimelineRange | null>, links = [link("A", "B"), link("B", "C")], before = r(0, 5), after = r(4, 9)) =>
  planDependencyShift({ movedId: "A", before, after, ranges: new Map(Object.entries(ranges)), links, mode });

describe("planDependencyShift", () => {
  it("overlap pushes each waiting task just past its moved blocker", () => {
    const { loop, shifts } = plan("overlap", { B: r(7, 12), C: r(13, 16) });
    expect(loop).toBe(false);
    expect(shifts.get("B")).toEqual(r(9, 14));
    expect(shifts.get("C")).toEqual(r(14, 17));
  });
  it("overlap lets slack absorb the move and passes nothing on", () => {
    expect(plan("overlap", { B: r(10, 15), C: r(15, 16) }).shifts.size).toBe(0);
  });
  it("overlap never moves tasks earlier", () => {
    expect(plan("overlap", { B: r(7, 12), C: r(13, 16) }, undefined, r(0, 5), r(-3, 2)).shifts.size).toBe(0);
  });
  it("overlap moves nobody when the end did not move later, even past an existing clash", () => {
    expect(plan("overlap", { B: r(3, 8), C: r(9, 10) }, undefined, r(0, 5), r(2, 5)).shifts.size).toBe(0);
    expect(plan("overlap", { B: r(3, 8), C: r(9, 10) }, undefined, r(0, 5), r(-1, 4)).shifts.size).toBe(0);
  });
  it("overlap treats scheduling an undated task as a move", () => {
    expect(plan("overlap", { B: r(2, 4), C: r(9, 10) }, undefined, null, r(0, 5)).shifts.get("B")).toEqual(r(5, 7));
  });
  it("overlap starts a task when its latest moved blocker ends", () => {
    const links = [link("A", "B"), link("A", "X"), link("X", "B")];
    const { shifts } = plan("overlap", { X: r(5, 8), B: r(8, 10) }, links, r(0, 5), r(0, 7));
    expect(shifts.get("X")).toEqual(r(7, 10));
    expect(shifts.get("B")).toEqual(r(10, 12));
  });
  it("overlap ignores blockers that did not move", () => {
    const links = [link("A", "B"), link("Z", "B")];
    expect(plan("overlap", { B: r(7, 12), Z: r(0, 20) }, links).shifts.get("B")).toEqual(r(9, 14));
  });
  it("keepGap moves everything downstream by the end's change, both ways", () => {
    expect(plan("keepGap", { B: r(7, 12), C: r(13, 16) }).shifts.get("C")).toEqual(r(17, 20));
    expect(plan("keepGap", { B: r(7, 12), C: r(13, 16) }, undefined, r(0, 5), r(-2, 3)).shifts.get("B")).toEqual(r(5, 10));
  });
  it("keepGap moves a task reached twice only once", () => {
    const links = [link("A", "B"), link("A", "C"), link("B", "D"), link("C", "D")];
    expect(plan("keepGap", { B: r(6, 7), C: r(6, 7), D: r(8, 9) }, links).shifts.get("D")).toEqual(r(12, 13));
  });
  it("keepGap does nothing without an old range", () => {
    expect(plan("keepGap", { B: r(7, 12), C: r(13, 16) }, undefined, null).shifts.size).toBe(0);
  });
  it("an undated task breaks the chain", () => {
    for (const mode of ["overlap", "keepGap"] as const) {
      expect(plan(mode, { B: null, C: r(5, 6) }).shifts.size).toBe(0);
    }
  });
  it("an undated branch cannot veto a dated branch with a loop beyond it", () => {
    const links = [link("A", "B"), link("B", "C"), link("A", "N"), link("N", "X"), link("X", "Y"), link("Y", "X")];
    const ranges = { B: r(6, 8), C: r(9, 10), N: null, X: r(9, 10), Y: r(10, 11) };
    const { loop, shifts } = plan("keepGap", ranges, links);
    expect(loop).toBe(false);
    expect([...shifts.entries()]).toEqual([["B", r(10, 12)], ["C", r(13, 14)]]);
    expect(plan("keepGap", ranges, [...links, link("B", "X")]).loop).toBe(true);
  });
  it("reports a loop and shifts nothing", () => {
    expect(plan("overlap", { B: r(7, 12), C: r(13, 16) }, [link("A", "B"), link("B", "C"), link("C", "B")])).toEqual({ loop: true, shifts: new Map() });
    expect(plan("overlap", { B: r(7, 12) }, [link("A", "B"), link("B", "A")]).loop).toBe(true);
    expect(plan("overlap", { B: r(7, 12) }, [link("A", "B"), link("B", "B")]).loop).toBe(true);
  });
  it("ignores rows and links not downstream of the moved row", () => {
    expect(plan("overlap", { B: r(7, 12), Q: r(0, 1), P: r(0, 1) }, [link("A", "B"), link("Q", "P"), link("P", "Q")]).loop).toBe(false);
  });
  it("overlap reports no loop downstream for an earlier or start-edge drag, since nothing could move", () => {
    const loop = [link("A", "B"), link("B", "C"), link("C", "B")];
    const nothing = { loop: false, shifts: new Map() };
    expect(plan("overlap", { B: r(7, 12), C: r(13, 16) }, loop, r(0, 5), r(-3, 2))).toEqual(nothing);
    expect(plan("overlap", { B: r(7, 12), C: r(13, 16) }, loop, r(0, 5), r(2, 5))).toEqual(nothing);
  });
  it("keepGap reports no loop downstream when the end did not change or there was no old range", () => {
    const loop = [link("A", "B"), link("B", "C"), link("C", "B")];
    const nothing = { loop: false, shifts: new Map() };
    expect(plan("keepGap", { B: r(7, 12), C: r(13, 16) }, loop, r(0, 5), r(2, 5))).toEqual(nothing);
    expect(plan("keepGap", { B: r(7, 12), C: r(13, 16) }, loop, null, r(0, 5))).toEqual(nothing);
  });
});

describe("canMoveWaitingTasks", () => {
  it("overlap can move waiting tasks only when the end moves later or the task gets its first dates", () => {
    expect(canMoveWaitingTasks("overlap", r(0, 5), r(0, 6))).toBe(true);
    expect(canMoveWaitingTasks("overlap", null, r(0, 1))).toBe(true);
    expect(canMoveWaitingTasks("overlap", r(0, 5), r(-2, 5))).toBe(false);
    expect(canMoveWaitingTasks("overlap", r(0, 5), r(-3, 2))).toBe(false);
  });
  it("keepGap can move waiting tasks only when an existing end changes", () => {
    expect(canMoveWaitingTasks("keepGap", r(0, 5), r(0, 4))).toBe(true);
    expect(canMoveWaitingTasks("keepGap", r(0, 5), r(3, 5))).toBe(false);
    expect(canMoveWaitingTasks("keepGap", null, r(0, 1))).toBe(false);
  });
});
