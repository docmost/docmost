import { Skeleton } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { CalendarFrame } from "@/ee/base/components/calendar/calendar-frame";
import {
  TIMELINE_AXIS_HEIGHT,
  TIMELINE_BAR_HEIGHT,
  TIMELINE_DEFAULT_TABLE_WIDTH,
  TIMELINE_ROW_HEIGHT,
} from "@/ee/base/components/timeline/timeline.constants";
import calendarClasses from "@/ee/base/styles/calendar.module.css";
import classes from "@/ee/base/styles/timeline.module.css";

const ROW_SHAPES = [
  { title: 0.62, left: 0.08, width: 0.22 },
  { title: 0.48, left: 0.2, width: 0.16 },
  { title: 0.7, left: 0.14, width: 0.34 },
  { title: 0.55, left: 0.42, width: 0.2 },
  { title: 0.4, left: 0.05, width: 0.28 },
  { title: 0.66, left: 0.36, width: 0.3 },
  { title: 0.52, left: 0.26, width: 0.12 },
  { title: 0.6, left: 0.5, width: 0.24 },
];

const SKELETON_STYLE = {
  "--timeline-row-height": `${TIMELINE_ROW_HEIGHT}px`,
  "--timeline-axis-height": `${TIMELINE_AXIS_HEIGHT}px`,
  "--timeline-bar-height": `${TIMELINE_BAR_HEIGHT}px`,
  "--timeline-table-width": `${TIMELINE_DEFAULT_TABLE_WIDTH}px`,
} as React.CSSProperties;

export function TimelineSkeleton({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  return (
    <CalendarFrame
      embedded={embedded}
      header={
        <>
          <Skeleton height={20} width={150} radius="sm" />
          <div className={calendarClasses.headerEnd}>
            <Skeleton height={26} width={72} radius="sm" />
            <Skeleton height={26} width={112} radius="sm" />
          </div>
        </>
      }
    >
      <div
        className={classes.skeleton}
        style={SKELETON_STYLE}
        role="status"
        aria-busy="true"
        aria-label={t("Loading timeline")}
        data-timeline-skeleton
      >
        <div className={classes.skeletonAxis}>
          <div className={classes.skeletonTable}>
            <Skeleton height={10} width={64} radius="sm" />
          </div>
          <div className={classes.skeletonTrack}>
            <Skeleton height={10} width={88} radius="sm" />
            <Skeleton height={10} width="70%" radius="sm" />
          </div>
        </div>
        {ROW_SHAPES.map((shape, index) => (
          <div key={index} className={classes.skeletonRow}>
            <div className={classes.skeletonTable}>
              <Skeleton height={10} width={`${shape.title * 100}%`} radius="sm" />
            </div>
            <div className={classes.skeletonTrack}>
              <Skeleton
                height={TIMELINE_BAR_HEIGHT}
                width={`${shape.width * 100}%`}
                radius="md"
                style={{ marginLeft: `${shape.left * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </CalendarFrame>
  );
}
