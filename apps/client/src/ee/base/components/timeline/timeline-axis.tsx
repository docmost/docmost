import { memo, useMemo, useSyncExternalStore } from "react";
import clsx from "clsx";
import {
  buildBands,
  buildTicks,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";
import type { TimelineVisibleDays } from "@/ee/base/components/timeline/use-timeline-viewport";
import classes from "@/ee/base/styles/timeline.module.css";

type TimelineAxisProps = {
  scale: TimelineScale;
  originDay: number;
  trackWidth: number;
  viewportDays: number;
  subscribeVisible: (listener: () => void) => () => void;
  getVisibleDays: () => TimelineVisibleDays;
  locale: string;
  weekStart: number;
  todayDay: number;
  hour12: boolean;
};

export const TimelineAxis = memo(function TimelineAxis({
  scale,
  originDay,
  trackWidth,
  viewportDays,
  subscribeVisible,
  getVisibleDays,
  locale,
  weekStart,
  todayDay,
  hour12,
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
  const centred = scale.tick === "day";

  return (
    <div className={classes.axisTrack} style={{ width: trackWidth }} aria-hidden>
      <div className={classes.bands}>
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
    </div>
  );
});
