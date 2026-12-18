import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TIMELINE_SCALES,
  dayToWall,
  ymdToDay,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";

const viewer = vi.hoisted(() => ({
  current: { timeZone: "UTC", weekStart: 1, today: "2026-11-28" },
}));
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => viewer.current,
}));

import { useTimelineViewport } from "./use-timeline-viewport";

const TODAY = ymdToDay("2026-11-28");
const month = TIMELINE_SCALES.month;
const VIEWPORT = 1000;
const STORAGE_KEY = "base-timeline-center:v1";

let frames: FrameRequestCallback[] = [];

function flushFrames() {
  act(() => {
    const queued = frames;
    frames = [];
    queued.forEach((frame) => frame(0));
  });
}

function makeScroller() {
  const scroller = document.createElement("div");
  scroller.scrollTo = vi.fn((options: ScrollToOptions) => {
    scroller.scrollLeft = options.left ?? scroller.scrollLeft;
  }) as unknown as typeof scroller.scrollTo;
  return scroller;
}

function renderViewport(scale: TimelineScale = month, width = VIEWPORT) {
  const scroller = makeScroller();
  const hook = renderHook(
    (props: { scale: TimelineScale; width: number }) => {
      const viewport = useTimelineViewport({
        viewId: "v1",
        scale: props.scale,
        trackViewportWidth: props.width,
      });
      viewport.scrollerRef.current = scroller;
      return viewport;
    },
    { initialProps: { scale, width } },
  );
  return { ...hook, scroller };
}

function scrollTo(scroller: HTMLElement, left: number) {
  act(() => {
    scroller.scrollLeft = left;
    scroller.dispatchEvent(new Event("scroll"));
  });
  flushFrames();
}

beforeEach(() => {
  localStorage.clear();
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useTimelineViewport", () => {
  it("lays the window out around today and centres today in the viewport", () => {
    const { result, scroller } = renderViewport();
    const { originDay } = result.current;

    expect(originDay).toBe(TODAY - month.halfRangeDays);
    expect(result.current.trackWidth).toBe(2 * month.halfRangeDays * month.pxPerDay);
    expect(result.current.dayToX(originDay + 3)).toBe(3 * month.pxPerDay);
    expect(result.current.xToDay(3 * month.pxPerDay)).toBe(originDay + 3);
    expect(scroller.scrollLeft).toBe((TODAY + 0.5 - originDay) * month.pxPerDay - VIEWPORT / 2);
    expect(result.current.centerDay()).toBeCloseTo(TODAY + 0.5);
    expect(result.current.getVisibleDays()).toEqual({
      startDay: TODAY + 0.5 - 12.5,
      endDay: TODAY + 0.5 + 12.5,
    });
  });

  it.each([
    ["left", 2_000],
    ["right", 50_000],
  ])("re-centres the window near the %s edge and keeps the middle day in place", (_edge, left) => {
    const { result, scroller } = renderViewport();
    const before = result.current.originDay;
    const middle = before + (left + VIEWPORT / 2) / month.pxPerDay;

    scrollTo(scroller, left);

    expect(result.current.originDay).toBe(Math.floor(middle) - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(middle);
    expect(scroller.scrollLeft).toBeCloseTo(
      (middle - result.current.originDay) * month.pxPerDay - VIEWPORT / 2,
    );
  });

  it("waits until a drag on the scrollbar ends before re-centring, then re-centres once", () => {
    const { result, scroller } = renderViewport();
    const before = result.current.originDay;
    const middle = before + (2_000 + VIEWPORT / 2) / month.pxPerDay;

    act(() => {
      scroller.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    scrollTo(scroller, 2_000);
    scrollTo(scroller, 1_000);
    scrollTo(scroller, 2_000);
    expect(result.current.originDay).toBe(before);

    act(() => {
      window.dispatchEvent(new Event("pointerup"));
    });
    const after = result.current.originDay;
    expect(after).toBe(Math.floor(middle) - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(middle);

    act(() => {
      window.dispatchEvent(new Event("pointerup"));
    });
    scrollTo(scroller, scroller.scrollLeft);
    expect(result.current.originDay).toBe(after);
  });

  it.each([
    ["a pointer move with no button down", () => new MouseEvent("pointermove", { buttons: 0 })],
    ["the next pointer press anywhere", () => new MouseEvent("pointerdown", { buttons: 1 })],
  ])("forgets a scrollbar drag whose release never arrived after %s", (_name, nextEvent) => {
    const { result, scroller } = renderViewport();
    const before = result.current.originDay;
    const middle = before + (2_000 + VIEWPORT / 2) / month.pxPerDay;

    act(() => {
      scroller.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { buttons: 1 }));
    });
    scrollTo(scroller, 2_000);
    expect(result.current.originDay).toBe(before);

    act(() => {
      window.dispatchEvent(nextEvent());
    });
    expect(result.current.originDay).toBe(Math.floor(middle) - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(middle);
  });

  it("re-centres during a drag that starts on the content", () => {
    const { result, scroller } = renderViewport();
    const content = document.createElement("div");
    scroller.appendChild(content);
    const before = result.current.originDay;

    act(() => {
      content.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    scrollTo(scroller, 2_000);

    expect(result.current.originDay).not.toBe(before);
  });

  it("keeps the window while the viewport stays clear of the edges and tells subscribers what is visible", () => {
    const { result, scroller } = renderViewport();
    const before = result.current.originDay;
    const listener = vi.fn();
    const unsubscribe = result.current.subscribeVisible(listener);

    scrollTo(scroller, 20_000);

    expect(result.current.originDay).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(result.current.getVisibleDays()).toEqual({
      startDay: before + 20_000 / month.pxPerDay,
      endDay: before + 21_000 / month.pxPerDay,
    });

    unsubscribe();
    scrollTo(scroller, 21_000);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("opens on the centre stored for the view", () => {
    const stored = ymdToDay("2026-03-15") + 0.5;
    localStorage.setItem(STORAGE_KEY, dayToWall(stored));
    const { result } = renderViewport();

    expect(result.current.originDay).toBe(Math.floor(stored) - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(stored);
  });

  it.each([
    ["storage that cannot be read", () => {
      vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
    }],
    ["a stored value that is no time", () => localStorage.setItem(STORAGE_KEY, "soon")],
  ])("opens on today with %s", (_name, arrange) => {
    arrange();
    const { result } = renderViewport();

    expect(result.current.originDay).toBe(TODAY - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(TODAY + 0.5);
  });

  it("stores the middle of the viewport once scrolling settles", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { result, scroller } = renderViewport();
    const middle = result.current.originDay + (20_000 + VIEWPORT / 2) / month.pxPerDay;

    scrollTo(scroller, 20_000);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    act(() => vi.advanceTimersByTime(1_000));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(dayToWall(middle));
  });

  it("stores nothing for a scroll while the viewport has no width", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stored = dayToWall(ymdToDay("2026-03-15") + 0.5);
    localStorage.setItem(STORAGE_KEY, stored);
    const { scroller } = renderViewport(month, 0);

    scrollTo(scroller, 0);
    act(() => vi.advanceTimersByTime(1_000));

    expect(localStorage.getItem(STORAGE_KEY)).toBe(stored);
  });

  it("keeps its place when the viewport loses its width and gets it back", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const quarter = TIMELINE_SCALES.quarter;
    const { result, scroller, rerender } = renderViewport(quarter);
    const before = result.current.centerDay();

    rerender({ scale: quarter, width: 0 });
    scrollTo(scroller, 0);
    act(() => vi.advanceTimersByTime(1_000));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    rerender({ scale: quarter, width: VIEWPORT });
    expect(Math.abs(result.current.centerDay() - before)).toBeLessThan(1);
    const { startDay, endDay } = result.current.getVisibleDays();
    expect(Math.abs((startDay + endDay) / 2 - before)).toBeLessThan(1);
  });

  it("keeps the middle day when the zoom changes", () => {
    const { result, scroller, rerender } = renderViewport();
    scrollTo(scroller, 20_000);
    const middle = result.current.centerDay();
    const week = TIMELINE_SCALES.week;

    rerender({ scale: week, width: VIEWPORT });

    expect(result.current.originDay).toBe(Math.floor(middle) - week.halfRangeDays);
    expect(result.current.trackWidth).toBe(2 * week.halfRangeDays * week.pxPerDay);
    expect(result.current.centerDay()).toBeCloseTo(middle);
  });

  it("scrolls smoothly to a day inside the window and re-centres on a day far outside it", () => {
    const { result, scroller } = renderViewport();
    const origin = result.current.originDay;

    act(() => result.current.scrollToDay(origin + 600, "start", true));
    expect(scroller.scrollTo).toHaveBeenCalledWith({
      left: 600 * month.pxPerDay,
      behavior: "smooth",
    });
    expect(result.current.originDay).toBe(origin);

    const far = origin + 5_000;
    act(() => result.current.scrollToDay(far, "center", true));
    expect(result.current.originDay).toBe(far - month.halfRangeDays);
    expect(result.current.centerDay()).toBeCloseTo(far);
  });
});
