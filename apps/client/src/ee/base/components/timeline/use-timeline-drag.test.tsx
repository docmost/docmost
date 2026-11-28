import { useRef } from "react";
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));

import { TIMELINE_SCALES } from "@/ee/base/services/timeline-scale";
import type { TimelineDateSource, TimelineRange } from "@/ee/base/services/timeline-adapter";
import { NEW_ROW_ID, useTimelineDrag, type TimelineDrag } from "./use-timeline-drag";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
  }
}

const month = TIMELINE_SCALES.month;
const ORIGIN = 20_000;
const source: TimelineDateSource = {
  start: { id: "due", name: "Due", type: "date", typeOptions: {} } as unknown as IBaseProperty,
};
const row = { id: "r1", cells: {} } as unknown as IBaseRow;
const ROWS = [row];
const RANGE: TimelineRange = { startDay: ORIGIN + 10, endDay: ORIGIN + 14 };
const xToDay = (x: number) => ORIGIN + x / month.pxPerDay;
const shifted = (days: number) => ({ startDay: RANGE.startDay + days, endDay: RANGE.endDay + days });

const onCommit = vi.fn((..._args: unknown[]) => true);
const onCreate = vi.fn();
const onOpen = vi.fn();
let latest: TimelineDrag;
let frames: FrameRequestCallback[] = [];

function Harness({ editable = true, rows = ROWS }: { editable?: boolean; rows?: IBaseRow[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  latest = useTimelineDrag({
    scale: month,
    source,
    xToDay,
    scrollerRef,
    tableWidth: 0,
    editable,
    rows,
    onCommit,
    onCreate,
    onOpen,
  });
  return (
    <div ref={scrollerRef} data-testid="scroller">
      <div data-testid="bar" {...latest.bindBar(row, RANGE)}>
        <span data-testid="start" data-timeline-handle="start" />
        <span data-testid="end" data-timeline-handle="end" />
      </div>
      <div data-testid="track" {...latest.bindTrack(NEW_ROW_ID)}>
        <button type="button">New</button>
      </div>
    </div>
  );
}

const pointer = (clientX: number, init: PointerEventInit = {}) => ({
  pointerId: 1,
  pointerType: "mouse",
  clientX,
  clientY: 10,
  ...init,
});
const press = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerDown(target, pointer(clientX, { button: 0, buttons: 1, ...init }));
const move = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerMove(target, pointer(clientX, { buttons: 1, ...init }));
const release = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerUp(target, pointer(clientX, { button: 0, buttons: 0, ...init }));
const drag = (target: Element, from: number, to: number) => {
  press(target, from);
  move(target, to);
  release(target, to);
};

function flushFrames() {
  act(() => {
    const queued = frames;
    frames = [];
    queued.forEach((frame) => frame(0));
  });
}

const bar = () => screen.getByTestId("bar");
const track = () => screen.getByTestId("track");

beforeEach(() => {
  onCommit.mockReset().mockReturnValue(true);
  onCreate.mockReset();
  onOpen.mockReset();
  frames = [];
  document.body.style.cursor = "";
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => true),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"]) {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  }
});

describe("useTimelineDrag", () => {
  it("starts dragging a bar once the pointer has moved 3 px", () => {
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 102);
    expect(latest.preview).toBeNull();

    move(bar(), 103);
    expect(latest.preview).toEqual({ rowId: "r1", range: RANGE, committed: false });
    expect(HTMLElement.prototype.setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("moves by whole days", () => {
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 150);
    expect(latest.preview?.range).toEqual(shifted(1));
    move(bar(), 20);
    expect(latest.preview?.range).toEqual(shifted(-2));
  });

  it("keeps a resized bar at least one day long", () => {
    render(<Harness />);
    press(screen.getByTestId("start"), 100);
    move(bar(), 100 + 9 * 40);
    expect(latest.preview?.range).toEqual({ startDay: RANGE.endDay - 1, endDay: RANGE.endDay });
  });

  it("commits once on release and holds the preview until the rows change", () => {
    const { rerender } = render(<Harness />);
    drag(bar(), 100, 180);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(row, shifted(2), "move");
    expect(latest.preview).toEqual({ rowId: "r1", range: shifted(2), committed: true });
    expect(latest.hoverRange).toEqual({ rowId: "r1", range: shifted(2), placeholder: false });

    rerender(<Harness rows={[{ ...row }]} />);
    expect(latest.preview).toBeNull();
  });

  it("drops the preview at once when nothing was sent", () => {
    onCommit.mockReturnValue(false);
    render(<Harness />);
    drag(bar(), 100, 180);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(latest.preview).toBeNull();
  });

  it("sends nothing and opens nothing when a drag ends on the dates it started on", () => {
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 130);
    expect(latest.preview?.range).toEqual(shifted(1));
    move(bar(), 105);
    release(bar(), 105);

    expect(onCommit).not.toHaveBeenCalled();
    expect(latest.preview).toBeNull();
    fireEvent.click(bar());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the row on a click that did not drag", () => {
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 102);
    release(bar(), 102);
    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels on Escape, puts the cursor back and swallows the click", () => {
    document.body.style.cursor = "wait";
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 180);
    expect(document.body.style.cursor).toBe("grabbing");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(latest.preview).toBeNull();
    expect(document.body.style.cursor).toBe("wait");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);

    move(bar(), 260);
    release(bar(), 260);
    expect(latest.preview).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(bar());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("resizes from an edge with an ew-resize cursor and cleans up on unmount", () => {
    const { unmount } = render(<Harness />);
    press(screen.getByTestId("end"), 100);
    move(bar(), 140);
    expect(document.body.style.cursor).toBe("ew-resize");
    expect(latest.preview?.range).toEqual({ startDay: RANGE.startDay, endDay: RANGE.endDay + 1 });

    unmount();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);
    release(document.body, 140);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels a drag whose release it never saw", () => {
    render(<Harness />);
    press(bar(), 100);
    move(bar(), 180);
    move(bar(), 190, { buttons: 0 });
    expect(latest.preview).toBeNull();
    expect(document.body.style.cursor).toBe("");

    release(bar(), 190);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("leaves touch and secondary buttons alone so a tap still opens the row", () => {
    render(<Harness />);
    press(bar(), 100, { pointerType: "touch" });
    move(bar(), 180, { pointerType: "touch" });
    release(bar(), 180, { pointerType: "touch" });
    press(bar(), 100, { button: 2, buttons: 2 });
    move(bar(), 180, { buttons: 2 });
    release(bar(), 180, { button: 2 });

    expect(latest.preview).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
    expect(HTMLElement.prototype.setPointerCapture).not.toHaveBeenCalled();
    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
  });

  it("scrolls while the pointer is near a track edge, faster the deeper it goes", () => {
    render(<Harness />);
    const scroller = screen.getByTestId("scroller");
    Object.defineProperty(scroller, "clientWidth", { configurable: true, value: 600 });
    press(bar(), 300);
    move(bar(), 600 - 24);
    flushFrames();
    expect(scroller.scrollLeft).toBe(12);
    expect(latest.preview?.range).toEqual(shifted(7));

    move(bar(), 700);
    flushFrames();
    expect(scroller.scrollLeft).toBe(36);

    move(bar(), 300);
    flushFrames();
    expect(scroller.scrollLeft).toBe(36);
    expect(frames).toHaveLength(0);
  });

  it("creates on the new line from a click or a drag", () => {
    render(<Harness />);
    drag(track(), 100, 100);
    expect(onCreate).toHaveBeenLastCalledWith({ startDay: ORIGIN + 2, endDay: ORIGIN + 3 });

    press(track(), 100);
    move(track(), 180);
    expect(latest.preview).toEqual({
      rowId: NEW_ROW_ID,
      range: { startDay: ORIGIN + 2, endDay: ORIGIN + 5 },
      committed: false,
    });
    release(track(), 180);
    expect(onCreate).toHaveBeenLastCalledWith({ startDay: ORIGIN + 2, endDay: ORIGIN + 5 });
    expect(latest.preview).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("shows a placeholder for the hovered day, but not over a button", () => {
    render(<Harness />);
    const button = screen.getByRole("button", { name: "New" });
    fireEvent.pointerMove(track(), pointer(100));
    expect(latest.hoverRange).toEqual({
      rowId: NEW_ROW_ID,
      range: { startDay: ORIGIN + 2, endDay: ORIGIN + 3 },
      placeholder: true,
    });

    fireEvent.pointerMove(button, pointer(100));
    expect(latest.hoverRange).toBeNull();
    drag(button, 100, 100);
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.pointerMove(track(), pointer(140));
    expect(latest.hoverRange?.range).toEqual({ startDay: ORIGIN + 3, endDay: ORIGIN + 4 });
    fireEvent.pointerLeave(track(), pointer(140));
    expect(latest.hoverRange).toBeNull();
  });

  it("gives viewers clicks and the hovered range only", () => {
    render(<Harness editable={false} />);
    fireEvent.pointerEnter(bar(), pointer(100));
    expect(latest.hoverRange).toEqual({ rowId: "r1", range: RANGE, placeholder: false });

    drag(bar(), 100, 180);
    drag(track(), 100, 180);
    fireEvent.pointerMove(track(), pointer(100));
    expect(latest.preview).toBeNull();
    expect(latest.hoverRange?.placeholder).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
  });
});
