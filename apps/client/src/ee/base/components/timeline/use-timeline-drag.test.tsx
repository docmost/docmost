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
import {
  dragPointer,
  movePointer,
  pointer,
  press,
  releasePointer,
  restorePointerCapture,
  stubPointerEvents,
} from "./pointer-test-utils";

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
const frames = new Map<number, FrameRequestCallback>();
let lastFrame = 0;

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
        <span data-testid="link" data-timeline-link="end" />
      </div>
      <div data-testid="track" {...latest.bindTrack(NEW_ROW_ID)}>
        <button type="button">New</button>
      </div>
    </div>
  );
}

function flushFrames() {
  act(() => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((frame) => frame(0));
  });
}

const bar = () => screen.getByTestId("bar");
const track = () => screen.getByTestId("track");

beforeEach(() => {
  onCommit.mockReset().mockReturnValue(true);
  onCreate.mockReset();
  onOpen.mockReset();
  frames.clear();
  document.body.style.cursor = "";
  stubPointerEvents();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    frames.set(++lastFrame, frame);
    return lastFrame;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  restorePointerCapture();
});

describe("useTimelineDrag", () => {
  it("starts dragging a bar once the pointer has moved 3 px", () => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 102);
    expect(latest.preview).toBeNull();

    movePointer(bar(), 103);
    expect(latest.preview).toEqual({ rowId: "r1", range: RANGE, committed: false });
    expect(HTMLElement.prototype.setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("moves by whole days", () => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 150);
    expect(latest.preview?.range).toEqual(shifted(1));
    movePointer(bar(), 20);
    expect(latest.preview?.range).toEqual(shifted(-2));
  });

  it("keeps a resized bar at least one day long", () => {
    render(<Harness />);
    press(screen.getByTestId("start"), 100);
    movePointer(bar(), 100 + 9 * 40);
    expect(latest.preview?.range).toEqual({ startDay: RANGE.endDay - 1, endDay: RANGE.endDay });
  });

  it("commits once on release and holds the preview until the rows change", () => {
    const { rerender } = render(<Harness />);
    dragPointer(bar(), 100, 180);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(row, shifted(2), "move", expect.any(Function));
    expect(latest.preview).toEqual({ rowId: "r1", range: shifted(2), committed: true });
    expect(latest.hoverRange).toEqual({ rowId: "r1", range: shifted(2), placeholder: false });

    rerender(<Harness rows={[{ ...row }]} />);
    expect(latest.preview).toBeNull();
  });

  it("puts the hovered range back on the bar's dates when the commit fails, unless the pointer moved on", () => {
    render(<Harness />);
    const failCommit = (call: number) => act(() => (onCommit.mock.calls[call][3] as () => void)());
    dragPointer(bar(), 100, 180);
    failCommit(0);
    expect(latest.hoverRange).toEqual({ rowId: "r1", range: RANGE, placeholder: false });

    dragPointer(bar(), 100, 260);
    fireEvent.pointerLeave(bar(), pointer(260));
    failCommit(1);
    expect(latest.hoverRange).toBeNull();
  });

  it("drops the preview at once when nothing was sent", () => {
    onCommit.mockReturnValue(false);
    render(<Harness />);
    dragPointer(bar(), 100, 180);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(latest.preview).toBeNull();
  });

  it("sends nothing and opens nothing when a drag ends on the dates it started on", () => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 130);
    expect(latest.preview?.range).toEqual(shifted(1));
    movePointer(bar(), 105);
    releasePointer(bar(), 105);

    expect(onCommit).not.toHaveBeenCalled();
    expect(latest.preview).toBeNull();
    fireEvent.click(bar());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the row on a click once the frame after a drag has passed", () => {
    render(<Harness />);
    dragPointer(bar(), 100, 180);
    flushFrames();
    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
  });

  it.each([
    ["the window loses focus", () => fireEvent.blur(window)],
    ["the browser cancels the pointer", () => fireEvent.pointerCancel(bar(), pointer(180))],
  ])("cancels a drag when %s", (_name, interrupt) => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 180);
    expect(document.body.style.cursor).toBe("grabbing");

    interrupt();
    expect(latest.preview).toBeNull();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);
    releasePointer(bar(), 180);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("lets a press's mousedown reach outside listeners and blocks only its default", () => {
    render(<Harness />);
    const outside = vi.fn();
    document.addEventListener("mousedown", outside);
    try {
      expect(press(bar(), 100)).toBe(true);
      expect(fireEvent.mouseDown(bar(), { button: 0 })).toBe(false);
      releasePointer(bar(), 100);
      expect(press(track(), 100)).toBe(true);
      expect(fireEvent.mouseDown(track(), { button: 0 })).toBe(false);
      releasePointer(track(), 100);
      expect(fireEvent.mouseDown(bar(), { button: 0 })).toBe(true);
      expect(outside).toHaveBeenCalledTimes(3);
    } finally {
      document.removeEventListener("mousedown", outside);
    }
  });

  it("forgets the hovered range after creating from it and when its row goes away", () => {
    render(<Harness />);
    fireEvent.pointerMove(track(), pointer(100));
    expect(latest.hoverRange?.placeholder).toBe(true);
    dragPointer(track(), 100, 100);
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(latest.hoverRange).toBeNull();

    fireEvent.pointerEnter(bar(), pointer(100));
    act(() => latest.clearHover(NEW_ROW_ID));
    expect(latest.hoverRange?.rowId).toBe("r1");
    act(() => latest.clearHover("r1"));
    expect(latest.hoverRange).toBeNull();
  });

  it("opens the row on a click that did not drag", () => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 102);
    releasePointer(bar(), 102);
    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels on Escape, puts the cursor back and swallows the click", () => {
    document.body.style.cursor = "wait";
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 180);
    expect(document.body.style.cursor).toBe("grabbing");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(latest.preview).toBeNull();
    expect(document.body.style.cursor).toBe("wait");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);

    movePointer(bar(), 260);
    releasePointer(bar(), 260);
    expect(latest.preview).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(bar());
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("resizes from an edge with an ew-resize cursor and cleans up on unmount", () => {
    const { unmount } = render(<Harness />);
    press(screen.getByTestId("end"), 100);
    movePointer(bar(), 140);
    expect(document.body.style.cursor).toBe("ew-resize");
    expect(latest.preview?.range).toEqual({ startDay: RANGE.startDay, endDay: RANGE.endDay + 1 });

    unmount();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);
    releasePointer(document.body, 140);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels a drag whose release it never saw", () => {
    render(<Harness />);
    press(bar(), 100);
    movePointer(bar(), 180);
    movePointer(bar(), 190, { buttons: 0 });
    expect(latest.preview).toBeNull();
    expect(document.body.style.cursor).toBe("");

    releasePointer(bar(), 190);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("leaves touch and secondary buttons alone so a tap still opens the row", () => {
    render(<Harness />);
    press(bar(), 100, { pointerType: "touch" });
    movePointer(bar(), 180, { pointerType: "touch" });
    releasePointer(bar(), 180, { pointerType: "touch" });
    press(bar(), 100, { button: 2, buttons: 2 });
    movePointer(bar(), 180, { buttons: 2 });
    releasePointer(bar(), 180, { button: 2 });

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
    movePointer(bar(), 600 - 24);
    flushFrames();
    expect(scroller.scrollLeft).toBe(12);
    expect(latest.preview?.range).toEqual(shifted(7));

    movePointer(bar(), 700);
    flushFrames();
    expect(scroller.scrollLeft).toBe(36);

    movePointer(bar(), 300);
    flushFrames();
    expect(scroller.scrollLeft).toBe(36);
    expect(frames.size).toBe(0);
  });

  it("creates on the new line from a click or a drag", () => {
    render(<Harness />);
    dragPointer(track(), 100, 100);
    expect(onCreate).toHaveBeenLastCalledWith({ startDay: ORIGIN + 2, endDay: ORIGIN + 3 });

    press(track(), 100);
    movePointer(track(), 180);
    expect(latest.preview).toEqual({
      rowId: NEW_ROW_ID,
      range: { startDay: ORIGIN + 2, endDay: ORIGIN + 5 },
      committed: false,
    });
    releasePointer(track(), 180);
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
    dragPointer(button, 100, 100);
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.pointerMove(track(), pointer(140));
    expect(latest.hoverRange?.range).toEqual({ startDay: ORIGIN + 3, endDay: ORIGIN + 4 });
    fireEvent.pointerLeave(track(), pointer(140));
    expect(latest.hoverRange).toBeNull();
  });

  it("leaves a press on a link dot to the link drag", () => {
    render(<Harness />);
    press(screen.getByTestId("link"), 100);
    movePointer(bar(), 180);
    releasePointer(bar(), 180);

    expect(latest.preview).toBeNull();
    expect(HTMLElement.prototype.setPointerCapture).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("gives viewers clicks and the hovered range only", () => {
    render(<Harness editable={false} />);
    fireEvent.pointerEnter(bar(), pointer(100));
    expect(latest.hoverRange).toEqual({ rowId: "r1", range: RANGE, placeholder: false });

    dragPointer(bar(), 100, 180);
    dragPointer(track(), 100, 180);
    fireEvent.pointerMove(track(), pointer(100));
    expect(latest.preview).toBeNull();
    expect(latest.hoverRange?.placeholder).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.click(bar());
    expect(onOpen).toHaveBeenCalledWith("r1");
  });
});
