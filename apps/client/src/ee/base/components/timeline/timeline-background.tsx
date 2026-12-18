import { memo, useEffect, useState } from "react";
import { weekdayOf, type TimelineScale } from "@/ee/base/services/timeline-scale";
import { todayMarkerDay } from "@/ee/base/components/timeline/use-timeline-viewport";
import classes from "@/ee/base/styles/timeline.module.css";

const MINUTE_MS = 60_000;

type TimelineBackgroundProps = {
  scale: TimelineScale;
  originDay: number;
  trackWidth: number;
  weekStart: number;
  today: string;
  timeZone: string;
};

export const TimelineBackground = memo(function TimelineBackground({
  scale,
  originDay,
  trackWidth,
  weekStart,
  today,
  timeZone,
}: TimelineBackgroundProps) {
  const subDay = scale.tick === "quarterHour" || scale.tick === "hour";
  const [, setMinute] = useState(0);
  useEffect(() => {
    if (!subDay) return;
    const timer = setInterval(() => setMinute((minute) => minute + 1), MINUTE_MS);
    return () => clearInterval(timer);
  }, [subDay]);

  const { pxPerDay } = scale;
  const lineEvery = {
    quarterHour: pxPerDay / 96,
    hour: pxPerDay / 24,
    day: pxPerDay,
    week: 7 * pxPerDay,
    month: 0,
  }[scale.tick];
  const layers: string[] = [];
  const sizes: string[] = [];
  const positions: string[] = [];
  if (lineEvery > 0) {
    const lineOffset = scale.tick === "week" ? (weekStart - weekdayOf(originDay) + 7) % 7 : 0;
    layers.push("linear-gradient(to right, var(--timeline-line) 0 1px, transparent 1px)");
    sizes.push(`${lineEvery}px 100%`);
    positions.push(`${lineOffset * pxPerDay}px 0`);
  }
  if (scale.shadeWeekends) {
    layers.push(
      `linear-gradient(to right, transparent ${5 * pxPerDay}px, var(--timeline-weekend) ${5 * pxPerDay}px)`,
    );
    sizes.push(`${7 * pxPerDay}px 100%`);
    positions.push(`${((1 - weekdayOf(originDay) + 7) % 7) * pxPerDay}px 0`);
  }
  const todayX = (todayMarkerDay(scale, today, timeZone) - originDay) * pxPerDay;

  return (
    <div
      className={classes.background}
      style={{
        width: trackWidth,
        backgroundImage: layers.join(", ") || undefined,
        backgroundSize: sizes.join(", ") || undefined,
        backgroundPosition: positions.join(", ") || undefined,
      }}
    >
      <div className={classes.todayLine} style={{ left: todayX }} />
    </div>
  );
});
