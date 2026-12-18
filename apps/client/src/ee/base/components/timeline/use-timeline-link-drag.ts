import {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { TimelineDependencyEdge } from "@/ee/base/services/timeline-dependencies";
import type { TimelinePointerProps } from "@/ee/base/components/timeline/use-timeline-drag";
import {
  TIMELINE_AXIS_HEIGHT,
  TIMELINE_DRAG_THRESHOLD_PX,
} from "@/ee/base/components/timeline/timeline.constants";

export type TimelineLinkSide = "start" | "end";

export type TimelineLinkPreview = {
  fromRowId: string;
  side: TimelineLinkSide;
  x: number;
  y: number;
  targetRowId: string | null;
};

export type TimelineLinkDrag = {
  linkPreview: TimelineLinkPreview | null;
  bindLinkDot: (rowId: string, side: TimelineLinkSide) => TimelinePointerProps;
};

type UseTimelineLinkDragArgs = {
  scrollerRef: RefObject<HTMLDivElement | null>;
  tableWidth: number;
  enabled: boolean;
  onLink: (edge: TimelineDependencyEdge) => void;
  onRequestSetup?: (rowId: string, side: TimelineLinkSide) => void;
};

// in the dependency layers' coordinates: x from the track's start, y from the first row's top
function pointInLayers({ scrollerRef, tableWidth }: UseTimelineLinkDragArgs, clientX: number, clientY: number) {
  const scroller = scrollerRef.current;
  if (!scroller) return null;
  const rect = scroller.getBoundingClientRect();
  return {
    x: clientX - rect.left - scroller.clientLeft - tableWidth + scroller.scrollLeft,
    y: clientY - rect.top - scroller.clientTop - TIMELINE_AXIS_HEIGHT + scroller.scrollTop,
  };
}

// only this timeline's bars, so a page with two embedded timelines never links across them
function barRowIdAt(target: EventTarget | null, scroller: HTMLElement | null) {
  const bar = target instanceof Element ? target.closest<HTMLElement>("[data-timeline-bar]") : null;
  return bar && scroller?.contains(bar) ? (bar.dataset.timelineBar ?? null) : null;
}

// the click after a link press lands on the dot's bar or a shared ancestor, and must not open a row
function swallowNextClick(scroller: HTMLElement | null) {
  if (!scroller) return;
  const swallow = (event: MouseEvent) => event.stopPropagation();
  scroller.addEventListener("click", swallow, { capture: true, once: true });
  requestAnimationFrame(() => scroller.removeEventListener("click", swallow, { capture: true }));
}

export function useTimelineLinkDrag(args: UseTimelineLinkDragArgs): TimelineLinkDrag {
  const { enabled } = args;
  const argsRef = useRef(args);
  useLayoutEffect(() => {
    argsRef.current = args;
  });
  const [linkPreview, setLinkPreview] = useState<TimelineLinkPreview | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelRef.current?.(), []);

  const blockPressDefault = useCallback((event: ReactMouseEvent) => {
    if (cancelRef.current) event.preventDefault();
  }, []);

  const startLink = useCallback((event: ReactPointerEvent, fromRowId: string, side: TimelineLinkSide) => {
    cancelRef.current?.();
    const { pointerId, clientX: startX, clientY: startY } = event;
    const dot = event.currentTarget;
    const needsSetup = !!argsRef.current.onRequestSetup;
    let moved = false;
    let cancelled = false;
    let bodyCursor: string | null = null;

    const targetAt = (target: EventTarget | null) => {
      const rowId = barRowIdAt(target, argsRef.current.scrollerRef.current);
      return rowId === fromRowId ? null : rowId;
    };

    const releaseCursor = () => {
      if (bodyCursor === null) return;
      document.body.style.cursor = bodyCursor;
      delete document.body.dataset.timelineDragging;
      bodyCursor = null;
    };

    const finish = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("blur", finish);
      releaseCursor();
      setLinkPreview(null);
      if (cancelRef.current === finish) cancelRef.current = null;
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if ((e.buttons & 1) === 0) {
        finish();
        return;
      }
      if (cancelled) return;
      if (!moved) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < TIMELINE_DRAG_THRESHOLD_PX) return;
        moved = true;
        if (needsSetup) {
          argsRef.current.onRequestSetup?.(fromRowId, side);
          return;
        }
        bodyCursor = document.body.style.cursor;
        document.body.style.cursor = "crosshair";
        document.body.dataset.timelineDragging = "";
      }
      if (needsSetup) return;
      const point = pointInLayers(argsRef.current, e.clientX, e.clientY);
      if (point) setLinkPreview({ fromRowId, side, ...point, targetRowId: targetAt(e.target) });
    };

    const handleUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      finish();
      swallowNextClick(argsRef.current.scrollerRef.current);
      if (needsSetup) {
        if (!moved && !cancelled && e.target instanceof Node && dot.contains(e.target)) {
          argsRef.current.onRequestSetup?.(fromRowId, side);
        }
        return;
      }
      const targetRowId = moved && !cancelled ? targetAt(e.target) : null;
      if (!targetRowId) return;
      argsRef.current.onLink(
        side === "end"
          ? { blockerId: fromRowId, waitingId: targetRowId }
          : { blockerId: targetRowId, waitingId: fromRowId },
      );
    };

    const handleCancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) finish();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || cancelled) return;
      cancelled = true;
      if (needsSetup) return;
      e.preventDefault();
      e.stopPropagation();
      releaseCursor();
      setLinkPreview(null);
    };

    cancelRef.current = finish;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("blur", finish);
  }, []);

  const bindLinkDot = useCallback(
    (rowId: string, side: TimelineLinkSide): TimelinePointerProps => {
      if (!enabled) return {};
      return {
        onMouseDown: blockPressDefault,
        onPointerDown: (event) => {
          if (event.button !== 0 || event.pointerType === "touch") return;
          startLink(event, rowId, side);
        },
      };
    },
    [enabled, startLink, blockPressDefault],
  );

  return { linkPreview, bindLinkDot };
}
