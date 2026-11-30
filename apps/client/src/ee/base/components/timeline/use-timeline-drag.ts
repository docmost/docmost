import {
  DOMAttributes,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { IBaseRow } from "@/ee/base/types/base.types";
import { snapDay, type TimelineScale } from "@/ee/base/services/timeline-scale";
import {
  applyTimelineEdit,
  dragCreateRange,
  placeholderRange,
  snapForSource,
  type TimelineDateSource,
  type TimelineEdit,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import { TIMELINE_AXIS_HEIGHT, TIMELINE_DRAG_THRESHOLD_PX } from "./timeline.constants";
import { startTimelineRowReorder, type ReorderTimelineRow } from "./timeline-row-reorder";

const AUTO_SCROLL_EDGE_PX = 48;
const AUTO_SCROLL_MAX_STEP_PX = 24;
const BAR_DIRECTION_THRESHOLD_PX = 8;
const MINUTES_PER_DAY = 1440;

export const NEW_ROW_ID = "new";

export type TimelineDragMode = TimelineEdit["mode"] | "create";

export type TimelinePreview = { rowId: string; range: TimelineRange; committed: boolean };

export type TimelineHover = { rowId: string; range: TimelineRange; placeholder: boolean };

export type TimelinePointerProps = Pick<
  DOMAttributes<HTMLDivElement>,
  "onClick" | "onMouseDown" | "onPointerDown" | "onPointerMove" | "onPointerEnter" | "onPointerLeave"
>;

export type TimelineDrag = {
  preview: TimelinePreview | null;
  hoverRange: TimelineHover | null;
  reorderOverlayRef: RefObject<HTMLDivElement | null>;
  bindBar: (row: IBaseRow, range: TimelineRange) => TimelinePointerProps;
  bindTrack: (target: IBaseRow | typeof NEW_ROW_ID) => TimelinePointerProps;
  clearHover: (rowId: string) => void;
};

type UseTimelineDragArgs = {
  scale: TimelineScale;
  source: TimelineDateSource;
  xToDay: (x: number) => number;
  scrollerRef: RefObject<HTMLDivElement | null>;
  tableWidth: number;
  editable: boolean;
  rows: IBaseRow[];
  onRowReorder?: ReorderTimelineRow;
  hasNextPage?: boolean;
  onCommit: (
    row: IBaseRow,
    range: TimelineRange,
    mode: TimelineDragMode,
    onFail: () => void,
  ) => boolean;
  onCreate: (range: TimelineRange) => void;
  onOpen: (rowId: string) => void;
};

const sameRange = (a: TimelineRange, b: TimelineRange) =>
  a.startDay === b.startDay && a.endDay === b.endDay;

const isOnButton = (event: ReactPointerEvent) =>
  event.target instanceof Element && event.target.closest("button") !== null;

function dayAtPointer({ scrollerRef, tableWidth, xToDay }: UseTimelineDragArgs, clientX: number) {
  const scroller = scrollerRef.current;
  if (!scroller) return null;
  const trackLeft = scroller.getBoundingClientRect().left + scroller.clientLeft + tableWidth;
  return xToDay(clientX - trackLeft + scroller.scrollLeft);
}

function autoScrollStep(pointer: number, start: number, end: number) {
  const towardsStart = start + AUTO_SCROLL_EDGE_PX - pointer;
  const towardsEnd = pointer - (end - AUTO_SCROLL_EDGE_PX);
  const depth = towardsStart > 0 ? -towardsStart : Math.max(towardsEnd, 0);
  return Math.max(-1, Math.min(1, depth / AUTO_SCROLL_EDGE_PX)) * AUTO_SCROLL_MAX_STEP_PX;
}

export function useTimelineDrag(args: UseTimelineDragArgs): TimelineDrag {
  const { editable, rows } = args;
  const canDragBar = editable || !!args.onRowReorder;
  const reorderOverlayRef = useRef<HTMLDivElement>(null);
  const argsRef = useRef(args);
  useLayoutEffect(() => {
    argsRef.current = args;
  });
  const [preview, setPreview] = useState<TimelinePreview | null>(null);
  const [hoverRange, setHoverRange] = useState<TimelineHover | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const clickSuppressedRef = useRef(false);

  useLayoutEffect(() => {
    setPreview((current) => (current?.committed ? null : current));
  }, [rows]);
  useEffect(() => () => cancelRef.current?.(), []);

  const clearHover = useCallback(
    (rowId: string) => setHoverRange((current) => (current?.rowId === rowId ? null : current)),
    [],
  );
  const blockPressDefault = useCallback((event: ReactMouseEvent) => {
    if (cancelRef.current) event.preventDefault();
  }, []);

  const startGesture = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      rowId: string,
      mode: TimelineDragMode,
      origin: TimelineRange,
    ) => {
      const startDay = dayAtPointer(argsRef.current, event.clientX);
      const scroller = argsRef.current.scrollerRef.current;
      if (startDay === null || !scroller) return;
      cancelRef.current?.();
      const element = event.currentTarget;
      const { pointerId, clientX: startX, clientY: startY } = event;
      let clientX = startX;
      let clientY = startY;
      let captureTarget = element;
      let reorder: ReturnType<typeof startTimelineRowReorder> | null = null;
      let contentObserver: ResizeObserver | undefined;
      let range = origin;
      let moved = false;
      let passedClickThreshold = false;
      let cancelled = false;
      let frame = 0;
      let bodyCursor: string | null = null;

      const rangeAt = (day: number) => {
        const { source, scale } = argsRef.current;
        if (mode === "create") return dragCreateRange(startDay, day, source, scale);
        const snap = snapForSource(source, scale);
        const deltaDays = snapDay(day - startDay, snap);
        return applyTimelineEdit(origin, { mode, deltaDays }, snap / MINUTES_PER_DAY);
      };

      const follow = () => {
        if (reorder) {
          const { rows, hasNextPage } = argsRef.current;
          reorder.update(clientX, clientY, rows, !!hasNextPage);
          return;
        }
        const day = dayAtPointer(argsRef.current, clientX);
        if (day === null) return;
        const next = rangeAt(day);
        if (sameRange(next, range)) return;
        range = next;
        setPreview({ rowId, range: next, committed: false });
      };

      const stopAutoScroll = () => {
        cancelAnimationFrame(frame);
        frame = 0;
      };

      const scrollStep = () => {
        const rect = scroller.getBoundingClientRect();
        const left = rect.left + scroller.clientLeft;
        if (reorder) {
          if (clientX < left || clientX >= left + scroller.clientWidth) return 0;
          const top = rect.top + scroller.clientTop;
          return autoScrollStep(clientY, top + TIMELINE_AXIS_HEIGHT, top + scroller.clientHeight);
        }
        return autoScrollStep(clientX, left + argsRef.current.tableWidth, left + scroller.clientWidth);
      };

      const autoScroll = () => {
        frame = 0;
        const step = scrollStep();
        if (step === 0) return;
        if (reorder) {
          const previous = scroller.scrollTop;
          scroller.scrollTop += step;
          if (scroller.scrollTop === previous) return;
        } else {
          scroller.scrollLeft += step;
        }
        follow();
        frame = requestAnimationFrame(autoScroll);
      };

      const requestAutoScroll = () => {
        if (!frame && scrollStep() !== 0) frame = requestAnimationFrame(autoScroll);
      };

      const releaseCursor = () => {
        if (bodyCursor === null) return;
        document.body.style.cursor = bodyCursor;
        delete document.body.dataset.timelineDragging;
        bodyCursor = null;
      };

      const clearReorder = () => {
        contentObserver?.disconnect();
        scroller.removeEventListener("scroll", follow);
        reorder?.remove();
        reorder = null;
      };

      const finish = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleCancel);
        window.removeEventListener("keydown", handleKeyDown, true);
        window.removeEventListener("blur", cancel);
        stopAutoScroll();
        releaseCursor();
        clearReorder();
        if (captureTarget.hasPointerCapture(pointerId)) captureTarget.releasePointerCapture(pointerId);
        if (cancelRef.current === cancel) cancelRef.current = null;
      };

      const cancel = () => {
        finish();
        setPreview(null);
      };

      const handleMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if ((e.buttons & 1) === 0) {
          cancel();
          return;
        }
        if (cancelled) return;
        clientX = e.clientX;
        clientY = e.clientY;
        if (!moved) {
          const dx = Math.abs(clientX - startX);
          const dy = Math.abs(clientY - startY);
          if (Math.hypot(dx, dy) < TIMELINE_DRAG_THRESHOLD_PX) return;
          passedClickThreshold = true;
          // Give a diagonal start room to settle while keeping precise horizontal date edits.
          if (mode === "move" && dy > dx / 2 && Math.max(dx, dy) < BAR_DIRECTION_THRESHOLD_PX) return;
          moved = true;
          if (mode === "move" && dy > dx) {
            const overlay = reorderOverlayRef.current;
            if (!argsRef.current.onRowReorder || !overlay) {
              cancelled = true;
              return;
            }
            reorder = startTimelineRowReorder(
              rowId, element, scroller, overlay, argsRef.current.tableWidth, startY,
            );
            // The original bar may leave the virtual window while scrolling.
            captureTarget = scroller;
            scroller.setPointerCapture(pointerId);
            scroller.addEventListener("scroll", follow);
            // Resume at a stationary pointer when the next page extends the canvas.
            contentObserver = new ResizeObserver(requestAutoScroll);
            contentObserver.observe(overlay);
          } else if (!argsRef.current.editable) {
            cancelled = true;
            return;
          }
          bodyCursor = document.body.style.cursor;
          document.body.style.cursor = mode === "move" ? "grabbing" : "ew-resize";
          document.body.dataset.timelineDragging = "";
          setHoverRange(null);
          setPreview(reorder ? null : { rowId, range, committed: false });
        }
        follow();
        requestAutoScroll();
      };

      const handleUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        const { onRowReorder, rows, hasNextPage } = argsRef.current;
        const wasReordering = !!reorder;
        const drop = reorder?.update(e.clientX, e.clientY, rows, !!hasNextPage);
        finish();
        if (passedClickThreshold || cancelled) {
          clickSuppressedRef.current = true;
          requestAnimationFrame(() => {
            clickSuppressedRef.current = false;
          });
        }
        if (cancelled || (!moved && mode !== "create")) return;
        if (wasReordering) {
          if (drop && onRowReorder && rows.some((row) => row.id === rowId)) {
            onRowReorder(rowId, drop.targetRowId, drop.position);
          }
          return;
        }
        if (!argsRef.current.editable) {
          setPreview(null);
          return;
        }
        const day = moved ? dayAtPointer(argsRef.current, e.clientX) : null;
        const final = day === null ? range : rangeAt(day);
        const { onCommit, onCreate } = argsRef.current;
        if (rowId === NEW_ROW_ID) {
          setPreview(null);
          setHoverRange(null);
          onCreate(final);
          return;
        }
        const row = rows.find((r) => r.id === rowId);
        const changed = mode === "create" || !sameRange(final, origin);
        // the bar snaps back, so the axis goes back to its dates if the pointer is still on it
        const handleFail = () =>
          setHoverRange((current) =>
            current?.rowId === rowId && !current.placeholder && sameRange(current.range, final)
              ? { ...current, range: origin }
              : current,
          );
        const sent = !!row && changed && onCommit(row, final, mode, handleFail);
        setPreview(sent ? { rowId, range: final, committed: true } : null);
        setHoverRange(
          mode === "create" ? null : { rowId, range: sent ? final : origin, placeholder: false },
        );
      };

      const handleCancel = (e: PointerEvent) => {
        if (e.pointerId === pointerId) cancel();
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || cancelled) return;
        e.preventDefault();
        e.stopPropagation();
        cancelled = true;
        stopAutoScroll();
        releaseCursor();
        clearReorder();
        setPreview(null);
      };

      cancelRef.current = cancel;
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleCancel);
      window.addEventListener("keydown", handleKeyDown, true);
      window.addEventListener("blur", cancel);
      element.setPointerCapture(pointerId);
    },
    [],
  );

  const bindBar = useCallback(
    (row: IBaseRow, range: TimelineRange): TimelinePointerProps => ({
      onClick: () => {
        if (!clickSuppressedRef.current) argsRef.current.onOpen(row.id);
      },
      onPointerEnter: (event) => {
        if (event.pointerType === "touch" || cancelRef.current) return;
        setHoverRange({ rowId: row.id, range, placeholder: false });
      },
      onPointerLeave: () => {
        if (!cancelRef.current) clearHover(row.id);
      },
      onMouseDown: canDragBar ? blockPressDefault : undefined,
      onPointerDown: canDragBar
        ? (event) => {
            if (event.button !== 0 || event.pointerType === "touch") return;
            const target = event.target instanceof Element ? event.target : null;
            // the link dots inside a bar start a link drag instead
            if (target?.closest("[data-timeline-link]")) return;
            const handle = target?.closest<HTMLElement>("[data-timeline-handle]");
            const edge = handle?.dataset.timelineHandle;
            startGesture(event, row.id, edge === "start" || edge === "end" ? edge : "move", range);
          }
        : undefined,
    }),
    [canDragBar, startGesture, clearHover, blockPressDefault],
  );

  const bindTrack = useCallback(
    (target: IBaseRow | typeof NEW_ROW_ID): TimelinePointerProps => {
      if (!editable) return {};
      const rowId = target === NEW_ROW_ID ? NEW_ROW_ID : target.id;
      const placeholderAt = (clientX: number) => {
        const day = dayAtPointer(argsRef.current, clientX);
        const { source, scale } = argsRef.current;
        return day === null ? null : placeholderRange(day, source, scale);
      };
      return {
        onPointerMove: (event) => {
          if (event.pointerType === "touch" || event.buttons !== 0 || cancelRef.current) return;
          const range = isOnButton(event) ? null : placeholderAt(event.clientX);
          setHoverRange((current) => {
            if (!range) return current?.rowId === rowId ? null : current;
            const same =
              current?.rowId === rowId && current.placeholder && sameRange(current.range, range);
            return same ? current : { rowId, range, placeholder: true };
          });
        },
        onPointerLeave: () => {
          if (!cancelRef.current) clearHover(rowId);
        },
        onMouseDown: blockPressDefault,
        onPointerDown: (event) => {
          if (event.button !== 0 || event.pointerType === "touch" || isOnButton(event)) return;
          const range = placeholderAt(event.clientX);
          if (range) startGesture(event, rowId, "create", range);
        },
      };
    },
    [editable, startGesture, clearHover, blockPressDefault],
  );

  return { preview, hoverRange, reorderOverlayRef, bindBar, bindTrack, clearHover };
}
