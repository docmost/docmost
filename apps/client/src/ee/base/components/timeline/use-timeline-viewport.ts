import { RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { isYmd } from "@docmost/base-formula/client";
import type { TimelineZoom } from "@/ee/base/types/base.types";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import { MAX_PICKER_DATE, MIN_PICKER_DATE } from "@/ee/base/utils/date-cell";
import { toWallString } from "@/ee/base/utils/wall-clock";
import {
  dayToWall,
  dayToYmd,
  wallToDay,
  ymdToDay,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";

const EDGE_FRACTION = 0.15;
const SAVE_DELAY_MS = 400;

export type TimelineAlign = "start" | "center";

export type TimelineVisibleDays = { startDay: number; endDay: number };

export type TimelineViewport = {
  scrollerRef: RefObject<HTMLDivElement | null>;
  originDay: number;
  trackWidth: number;
  dayToX: (day: number) => number;
  xToDay: (x: number) => number;
  getVisibleDays: () => TimelineVisibleDays;
  subscribeVisible: (listener: () => void) => () => void;
  scrollToDay: (day: number, align: TimelineAlign, smooth?: boolean) => void;
  centerDay: () => number;
};

type UseTimelineViewportArgs = {
  viewId: string;
  scale: TimelineScale;
  trackViewportWidth: number;
};

type TimelineAnchor = { day: number; align: TimelineAlign };

type TimelineWindow = {
  zoom: TimelineZoom;
  center: number;
  anchor: TimelineAnchor | null;
};

type TimelineMetrics = {
  originDay: number;
  pxPerDay: number;
  trackWidth: number;
  viewportWidth: number;
};

export function todayMarkerDay(scale: TimelineScale, today: string, timeZone: string): number {
  if (scale.tick === "quarterHour" || scale.tick === "hour") {
    return wallToDay(toWallString(new Date().toISOString(), timeZone));
  }
  return ymdToDay(today) + 0.5;
}

function readStoredCenter(key: string): number | null {
  try {
    const day = wallToDay(localStorage.getItem(key) ?? "");
    const ymd = dayToYmd(day);
    return isYmd(ymd) && ymd >= MIN_PICKER_DATE && ymd <= MAX_PICKER_DATE ? day : null;
  } catch {
    return null;
  }
}

function writeStoredCenter(key: string, day: number) {
  try {
    localStorage.setItem(key, dayToWall(day));
  } catch {
    return;
  }
}

function isClearOfEdges(left: number, metrics: TimelineMetrics): boolean {
  const edge = metrics.trackWidth * EDGE_FRACTION;
  return left >= edge && left + metrics.viewportWidth <= metrics.trackWidth - edge;
}

function anchorLeft(anchor: TimelineAnchor, originDay: number, pxPerDay: number, viewportWidth: number) {
  return (anchor.day - originDay) * pxPerDay - (anchor.align === "center" ? viewportWidth / 2 : 0);
}

export function useTimelineViewport({
  viewId,
  scale,
  trackViewportWidth,
}: UseTimelineViewportArgs): TimelineViewport {
  const viewer = useViewerDateContext();
  const storageKey = `base-timeline-center:${viewId}`;
  const scrollerRef = useRef<HTMLDivElement>(null);

  const [frame, setFrame] = useState<TimelineWindow>(() => {
    const day = readStoredCenter(storageKey) ?? todayMarkerDay(scale, viewer.today, viewer.timeZone);
    return { zoom: scale.zoom, center: Math.floor(day), anchor: { day, align: "center" } };
  });
  const visibleRef = useRef<TimelineVisibleDays>(null);
  visibleRef.current ??= { startDay: frame.anchor.day, endDay: frame.anchor.day };

  let current = frame;
  if (frame.zoom !== scale.zoom) {
    const { startDay, endDay } = visibleRef.current;
    const day = (startDay + endDay) / 2;
    current = { zoom: scale.zoom, center: Math.floor(day), anchor: { day, align: "center" } };
    setFrame(current);
  }

  const { pxPerDay, halfRangeDays } = scale;
  const originDay = current.center - halfRangeDays;
  const trackWidth = 2 * halfRangeDays * pxPerDay;

  const metricsRef = useRef<TimelineMetrics>({
    originDay,
    pxPerDay,
    trackWidth,
    viewportWidth: trackViewportWidth,
  });
  useLayoutEffect(() => {
    metricsRef.current = { originDay, pxPerDay, trackWidth, viewportWidth: trackViewportWidth };
  });

  const listenersRef = useRef(new Set<() => void>());
  const subscribeVisible = useCallback((listener: () => void) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const getVisibleDays = useCallback(() => visibleRef.current, []);

  const publish = useCallback(() => {
    const scroller = scrollerRef.current;
    const metrics = metricsRef.current;
    if (!scroller || metrics.viewportWidth <= 0) return;
    const startDay = metrics.originDay + scroller.scrollLeft / metrics.pxPerDay;
    const endDay = startDay + metrics.viewportWidth / metrics.pxPerDay;
    const visible = visibleRef.current;
    if (visible.startDay === startDay && visible.endDay === endDay) return;
    visibleRef.current = { startDay, endDay };
    listenersRef.current.forEach((listener) => listener());
  }, []);

  const centerDay = useCallback(() => {
    const metrics = metricsRef.current;
    const left = scrollerRef.current?.scrollLeft ?? 0;
    return metrics.originDay + (left + metrics.viewportWidth / 2) / metrics.pxPerDay;
  }, []);

  const scrollToDay = useCallback((day: number, align: TimelineAlign, smooth = false) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const metrics = metricsRef.current;
    const anchor = { day, align };
    const left = anchorLeft(anchor, metrics.originDay, metrics.pxPerDay, metrics.viewportWidth);
    if (isClearOfEdges(left, metrics)) {
      if (smooth) scroller.scrollTo({ left, behavior: "smooth" });
      else scroller.scrollLeft = left;
      return;
    }
    const middle = align === "center" ? day : day + metrics.viewportWidth / 2 / metrics.pxPerDay;
    setFrame((prev) => ({ ...prev, center: Math.floor(middle), anchor }));
  }, []);

  const appliedRef = useRef<{ frame: TimelineWindow; originDay: number } | null>(null);
  const unmeasuredRef = useRef(false);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (trackViewportWidth <= 0) {
      unmeasuredRef.current = true;
      return;
    }
    const applied = appliedRef.current;
    if (current.anchor && applied?.frame !== current) {
      scroller.scrollLeft = anchorLeft(current.anchor, originDay, pxPerDay, trackViewportWidth);
    } else if (unmeasuredRef.current) {
      const { startDay, endDay } = visibleRef.current;
      const anchor: TimelineAnchor = { day: (startDay + endDay) / 2, align: "center" };
      scroller.scrollLeft = anchorLeft(anchor, originDay, pxPerDay, trackViewportWidth);
    } else if (applied && applied.originDay !== originDay) {
      scroller.scrollLeft += (applied.originDay - originDay) * pxPerDay;
    }
    unmeasuredRef.current = false;
    appliedRef.current = { frame: current, originDay };
    publish();
  }, [current, originDay, pxPerDay, trackViewportWidth, publish]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let frameId = 0;
    let framePending = false;
    let thumbDragging = false;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    let unsavedCenter: number | null = null;

    const save = () => {
      saveTimer = null;
      if (unsavedCenter === null) return;
      writeStoredCenter(storageKey, unsavedCenter);
      unsavedCenter = null;
    };

    const recentre = () => {
      const metrics = metricsRef.current;
      if (metrics.viewportWidth <= 0 || isClearOfEdges(scroller.scrollLeft, metrics)) return;
      const center = Math.floor(centerDay());
      setFrame((prev) => (prev.center === center ? prev : { ...prev, center, anchor: null }));
    };

    const onFrame = () => {
      framePending = false;
      if (metricsRef.current.viewportWidth <= 0) return;
      publish();
      if (!thumbDragging) recentre();
      unsavedCenter = centerDay();
      if (saveTimer !== null) clearTimeout(saveTimer);
      saveTimer = setTimeout(save, SAVE_DELAY_MS);
    };

    const onScroll = () => {
      if (framePending) return;
      framePending = true;
      frameId = requestAnimationFrame(onFrame);
    };

    const endThumbDrag = () => {
      if (!thumbDragging) return;
      thumbDragging = false;
      window.removeEventListener("pointerup", endThumbDrag, true);
      window.removeEventListener("pointercancel", endThumbDrag, true);
      window.removeEventListener("pointerdown", endThumbDrag, true);
      window.removeEventListener("pointermove", onThumbMove, true);
      recentre();
    };

    const onThumbMove = (event: PointerEvent) => {
      if (event.buttons === 0) endThumbDrag();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.target !== scroller || thumbDragging) return;
      thumbDragging = true;
      window.addEventListener("pointerup", endThumbDrag, true);
      window.addEventListener("pointercancel", endThumbDrag, true);
      window.addEventListener("pointerdown", endThumbDrag, true);
      window.addEventListener("pointermove", onThumbMove, true);
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("pointerdown", onPointerDown);
    scroller.addEventListener("lostpointercapture", endThumbDrag);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("pointerdown", onPointerDown);
      scroller.removeEventListener("lostpointercapture", endThumbDrag);
      window.removeEventListener("pointerup", endThumbDrag, true);
      window.removeEventListener("pointercancel", endThumbDrag, true);
      window.removeEventListener("pointerdown", endThumbDrag, true);
      window.removeEventListener("pointermove", onThumbMove, true);
      cancelAnimationFrame(frameId);
      if (saveTimer !== null) clearTimeout(saveTimer);
      save();
    };
  }, [storageKey, publish, centerDay]);

  const dayToX = useCallback((day: number) => (day - originDay) * pxPerDay, [originDay, pxPerDay]);
  const xToDay = useCallback((x: number) => originDay + x / pxPerDay, [originDay, pxPerDay]);

  return {
    scrollerRef,
    originDay,
    trackWidth,
    dayToX,
    xToDay,
    getVisibleDays,
    subscribeVisible,
    scrollToDay,
    centerDay,
  };
}
