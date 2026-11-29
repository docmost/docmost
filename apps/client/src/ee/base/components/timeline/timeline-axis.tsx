import { memo, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import clsx from "clsx";
import {
  buildBands,
  buildTicks,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import type { TimelineVisibleDays } from "@/ee/base/components/timeline/use-timeline-viewport";
import classes from "@/ee/base/styles/timeline.module.css";

const SECONDS_PER_DAY = 86_400;
const EPSILON = 1e-9;

const dateOf = (day: number) => new Date(Math.round(day * SECONDS_PER_DAY) * 1000);

type TimelineAxisProps = {
  scale: TimelineScale;
  originDay: number;
  trackWidth: number;
  viewportDays: number;
  tableHidden: boolean;
  subscribeVisible: (listener: () => void) => () => void;
  getVisibleDays: () => TimelineVisibleDays;
  locale: string;
  weekStart: number;
  todayDay: number;
  hour12: boolean;
  range: TimelineRange | null;
  withTime: boolean;
};

export const TimelineAxis = memo(function TimelineAxis({
  scale,
  originDay,
  trackWidth,
  viewportDays,
  tableHidden,
  subscribeVisible,
  getVisibleDays,
  locale,
  weekStart,
  todayDay,
  hour12,
  range,
  withTime,
}: TimelineAxisProps) {
  const span = viewportDays > 0 ? viewportDays : 1;
  const chunk = useSyncExternalStore(subscribeVisible, () =>
    Math.floor(getVisibleDays().startDay / span),
  );
  const { pxPerDay } = scale;
  const fromDay = Math.max(originDay, (chunk - 1) * span);
  const toDay = Math.min(originDay + trackWidth / pxPerDay, (chunk + 3) * span);

  const bands = useMemo(
    () => buildBands(scale, fromDay, toDay, locale),
    [scale, fromDay, toDay, locale],
  );
  const ticks = useMemo(
    () => buildTicks(scale, fromDay, toDay, { weekStart, todayDay, locale, hour12 }),
    [scale, fromDay, toDay, weekStart, todayDay, locale, hour12],
  );
  const bandsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const strip = bandsRef.current;
    if (!strip || !tableHidden || typeof IntersectionObserver === "undefined") return;
    const labels = strip.querySelectorAll<HTMLElement>(`.${classes.bandLabel}`);
    if (!labels.length) return;

    // Drop the outgoing heading when it no longer fits beside the table button.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, boundingClientRect, rootBounds } of entries) {
          target.toggleAttribute("data-clipped", !!rootBounds && boundingClientRect.left < rootBounds.left);
        }
      },
      {
        root: strip.closest("[data-timeline-scroller]"),
        rootMargin: `0px 0px 0px -${getComputedStyle(labels[0]).left}`,
        threshold: 1,
      },
    );
    labels.forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [bands, tableHidden]);

  const centred = scale.tick === "day";
  return (
    <div className={classes.axisTrack} style={{ width: trackWidth }} aria-hidden>
      <div className={classes.bands} ref={bandsRef}>
        {bands.map((band) => {
          const start = Math.max(band.start, fromDay);
          return (
            <div
              key={band.start}
              className={clsx(classes.band, band.start >= fromDay && classes.bandStart)}
              style={{ left: (start - originDay) * pxPerDay, width: (band.end - start) * pxPerDay }}
            >
              <span className={classes.bandLabel}>{band.label}</span>
            </div>
          );
        })}
      </div>
      <div className={classes.ticks}>
        {ticks.map((tick) => (
          <span
            key={tick.day}
            className={clsx(classes.tick, centred && classes.tickCentred)}
            style={{ left: (tick.day - originDay + (centred ? 0.5 : 0)) * pxPerDay }}
          >
            {tick.isToday ? <span className={classes.today}>{tick.label}</span> : tick.label}
          </span>
        ))}
      </div>
      {range && (
        <TimelineAxisRange
          range={range}
          originDay={originDay}
          trackWidth={trackWidth}
          scale={scale}
          locale={locale}
          hour12={hour12}
          withTime={withTime}
        />
      )}
    </div>
  );
});

type TimelineAxisRangeProps = {
  range: TimelineRange;
  originDay: number;
  trackWidth: number;
  scale: TimelineScale;
  locale: string;
  hour12: boolean;
  withTime: boolean;
};

function TimelineAxisRange({
  range,
  originDay,
  trackWidth,
  scale,
  locale,
  hour12,
  withTime,
}: TimelineAxisRangeProps) {
  const showTime = withTime && (scale.tick === "quarterHour" || scale.tick === "hour");
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        ...(showTime ? { hour: "numeric", minute: "2-digit", hour12 } : { month: "short", day: "numeric" }),
        timeZone: "UTC",
      }),
    [locale, showTime, hour12],
  );
  const startX = (range.startDay - originDay) * scale.pxPerDay;
  const endX = (range.endDay - originDay) * scale.pxPerDay;
  if (endX <= 0 || startX >= trackWidth) return null;
  const left = Math.max(startX, 0);
  const start = format.format(dateOf(range.startDay));
  const end = format.format(dateOf(showTime ? range.endDay : Math.ceil(range.endDay - EPSILON) - 1));

  return (
    <div
      className={classes.axisRange}
      data-timeline-axis-range
      style={{ left, width: Math.min(endX, trackWidth) - left }}
    >
      <span className={classes.axisRangeLabel}>{start}</span>
      {end !== start && <span className={classes.axisRangeLabel}>{end}</span>}
    </div>
  );
}
