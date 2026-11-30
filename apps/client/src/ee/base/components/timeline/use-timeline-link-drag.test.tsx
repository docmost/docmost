import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIMELINE_AXIS_HEIGHT } from "./timeline.constants";
import { isTimelinePress } from "./timeline-press";
import { useTimelineLinkDrag, type TimelineLinkDrag } from "./use-timeline-link-drag";
import {
  movePointer,
  pointer,
  press,
  releasePointer,
  restorePointerCapture,
  stubPointerEvents,
} from "./pointer-test-utils";

const TABLE_WIDTH = 100;
const onLink = vi.fn();
const barClick = vi.fn();
let latest: TimelineLinkDrag;
let frames: FrameRequestCallback[] = [];

function Harness({ enabled = true }: { enabled?: boolean }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  latest = useTimelineLinkDrag({ scrollerRef, tableWidth: TABLE_WIDTH, enabled, onLink });
  return (
    <>
      <div ref={scrollerRef} data-testid="scroller">
        <div data-testid="track-a">
          <div data-testid="bar-a" data-timeline-bar="a" onClick={barClick}>
            <span data-testid="a-start" data-timeline-link="start" {...latest.bindLinkDot("a", "start")} />
            <span data-testid="a-end" data-timeline-link="end" {...latest.bindLinkDot("a", "end")} />
          </div>
        </div>
        <div data-testid="track-b">
          <div data-testid="bar-b" data-timeline-bar="b">
            <span data-testid="b-title">Build</span>
          </div>
        </div>
      </div>
      <div data-testid="other-timeline-bar" data-timeline-bar="c" />
    </>
  );
}

const el = (testId: string) => screen.getByTestId(testId);
const at = (clientX: number) => ({ x: clientX - TABLE_WIDTH, y: 100 - TIMELINE_AXIS_HEIGHT });

function flushFrames() {
  act(() => {
    const queued = frames;
    frames = [];
    queued.forEach((frame) => frame(0));
  });
}

beforeEach(() => {
  onLink.mockReset();
  barClick.mockReset();
  frames = [];
  document.body.style.cursor = "";
  stubPointerEvents();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  restorePointerCapture();
});

describe("useTimelineLinkDrag", () => {
  it("makes the bar it is dropped on wait on the end dot's bar", () => {
    render(<Harness />);
    press(el("a-end"), 100);
    movePointer(el("b-title"), 160);
    expect(latest.linkPreview).toEqual({ fromRowId: "a", side: "end", ...at(160), targetRowId: "b" });

    releasePointer(el("b-title"), 160);
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(onLink).toHaveBeenCalledWith({ blockerId: "a", waitingId: "b" });
    expect(latest.linkPreview).toBeNull();
  });

  it("makes the start dot's bar wait on the bar it is dropped on", () => {
    render(<Harness />);
    press(el("a-start"), 100);
    movePointer(el("bar-b"), 40);
    expect(latest.linkPreview).toEqual({ fromRowId: "a", side: "start", ...at(40), targetRowId: "b" });

    releasePointer(el("bar-b"), 40);
    expect(onLink).toHaveBeenCalledWith({ blockerId: "b", waitingId: "a" });
  });

  it.each([
    [
      "on Escape",
      () => {
        movePointer(el("bar-b"), 160);
        fireEvent.keyDown(window, { key: "Escape" });
        expect(latest.linkPreview).toBeNull();
        expect(document.body.style.cursor).toBe("");
        releasePointer(el("bar-b"), 160);
      },
    ],
    [
      "when dropped on its own bar",
      () => {
        movePointer(el("bar-b"), 160);
        movePointer(el("bar-a"), 120);
        expect(latest.linkPreview?.targetRowId).toBeNull();
        releasePointer(el("bar-a"), 120);
      },
    ],
    [
      "when dropped on an empty track",
      () => {
        movePointer(el("track-b"), 300);
        expect(latest.linkPreview?.targetRowId).toBeNull();
        releasePointer(el("track-b"), 300);
      },
    ],
    [
      "when dropped on another timeline's bar",
      () => {
        movePointer(el("other-timeline-bar"), 300);
        expect(latest.linkPreview?.targetRowId).toBeNull();
        releasePointer(el("other-timeline-bar"), 300);
      },
    ],
  ])("cancels %s without linking", (_name, finish) => {
    render(<Harness />);
    press(el("a-end"), 100);
    finish();

    expect(onLink).not.toHaveBeenCalled();
    expect(latest.linkPreview).toBeNull();
  });

  it("shows the dashed line once the pointer has moved 3 px, with a crosshair until the drop", () => {
    document.body.style.cursor = "wait";
    render(<Harness />);
    press(el("a-end"), 100);
    movePointer(el("a-end"), 102);
    expect(latest.linkPreview).toBeNull();
    expect(document.body.style.cursor).toBe("wait");

    movePointer(el("a-end"), 103);
    expect(latest.linkPreview).toEqual({ fromRowId: "a", side: "end", ...at(103), targetRowId: null });
    expect(document.body.style.cursor).toBe("crosshair");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(true);

    releasePointer(el("b-title"), 160);
    expect(document.body.style.cursor).toBe("wait");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);
  });

  it("keeps the click that ends a press on a dot from the dot's bar", () => {
    render(<Harness />);
    press(el("a-end"), 100);
    releasePointer(el("a-end"), 100);
    fireEvent.click(el("a-end"));

    press(el("a-start"), 100);
    movePointer(el("bar-b"), 40);
    movePointer(el("bar-a"), 100);
    releasePointer(el("bar-a"), 100);
    fireEvent.click(el("bar-a"));
    expect(barClick).not.toHaveBeenCalled();

    flushFrames();
    fireEvent.click(el("bar-a"));
    expect(barClick).toHaveBeenCalledTimes(1);
  });

  it("lets a press reach outside listeners and blocks only its mousedown default", () => {
    render(<Harness />);
    const outside = vi.fn();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("mousedown", outside);
    try {
      expect(press(el("a-end"), 100)).toBe(true);
      expect(fireEvent.mouseDown(el("a-end"), { button: 0 })).toBe(false);
      releasePointer(el("a-end"), 100);
      expect(fireEvent.mouseDown(el("a-end"), { button: 0 })).toBe(true);
      expect(outside.mock.calls.map(([event]) => event.type)).toEqual(["pointerdown", "mousedown", "mousedown"]);
    } finally {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("mousedown", outside);
    }
  });

  it.each([
    ["the window loses focus", () => fireEvent.blur(window)],
    ["the browser cancels the pointer", () => fireEvent.pointerCancel(el("bar-b"), pointer(160))],
    ["the pointer moves with no button pressed", () => movePointer(el("bar-b"), 170, { buttons: 0 })],
  ])("cancels when %s", (_name, interrupt) => {
    render(<Harness />);
    press(el("a-end"), 100);
    movePointer(el("bar-b"), 160);
    interrupt();
    expect(latest.linkPreview).toBeNull();
    expect(document.body.style.cursor).toBe("");

    releasePointer(el("bar-b"), 160);
    expect(onLink).not.toHaveBeenCalled();
  });

  it("puts the cursor back when the timeline goes away mid-drag", () => {
    const { unmount } = render(<Harness />);
    press(el("a-end"), 100);
    movePointer(el("bar-b"), 160);
    unmount();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.hasAttribute("data-timeline-dragging")).toBe(false);
  });

  it("leaves touch, secondary buttons and a disabled timeline alone", () => {
    const { rerender } = render(<Harness />);
    press(el("a-end"), 100, { pointerType: "touch" });
    movePointer(el("bar-b"), 160, { pointerType: "touch" });
    releasePointer(el("bar-b"), 160, { pointerType: "touch" });
    press(el("a-end"), 100, { button: 2, buttons: 2 });
    movePointer(el("bar-b"), 160, { buttons: 2 });
    releasePointer(el("bar-b"), 160, { button: 2 });

    rerender(<Harness enabled={false} />);
    press(el("a-end"), 100);
    movePointer(el("bar-b"), 160);
    expect(latest.linkPreview).toBeNull();
    releasePointer(el("bar-b"), 160);

    expect(onLink).not.toHaveBeenCalled();
  });

  it("counts a press on a link dot as a timeline press, so a page embed leaves it alone", () => {
    const dot = document.body.appendChild(document.createElement("span"));
    dot.setAttribute("data-timeline-link", "end");
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    Object.defineProperty(mouseDown, "target", { value: dot });
    try {
      expect(isTimelinePress(mouseDown)).toBe(true);
    } finally {
      dot.remove();
    }
  });
});
