import { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import type { TimelinePointerProps } from "@/ee/base/components/timeline/use-timeline-drag";
import type { TimelineLinkDrag } from "@/ee/base/components/timeline/use-timeline-link-drag";
import { systemAccessorFor } from "@/ee/base/property-types/property-type.registry";
import { CardField } from "@/ee/base/components/kanban/card-field/card-field";
import classes from "@/ee/base/styles/timeline.module.css";

const MIN_RESIZABLE_WIDTH = 24;
const MIN_GRIP_WIDTH = 48;

export type FormatTimelineRange = (range: TimelineRange, edge?: "start" | "end") => string;

type TimelineBarProps = {
  row: IBaseRow;
  range: TimelineRange;
  title: string;
  properties: IBaseProperty[];
  pageId: string;
  dayToX: (day: number) => number;
  trackWidth: number;
  formatRange: FormatTimelineRange;
  showEdgeDates: boolean;
  resizable: boolean;
  pointerProps: TimelinePointerProps;
  linkable: boolean;
  bindLinkDot: TimelineLinkDrag["bindLinkDot"];
  onOpen: (rowId: string) => void;
};

export function TimelineBar({
  row,
  range,
  title,
  properties,
  pageId,
  dayToX,
  trackWidth,
  formatRange,
  showEdgeDates,
  resizable,
  pointerProps,
  linkable,
  bindLinkDot,
  onOpen,
}: TimelineBarProps) {
  const { t } = useTranslation();
  const start = dayToX(range.startDay);
  const end = dayToX(range.endDay);
  if (end <= 0 || start >= trackWidth) return null;
  const left = Math.max(start, 0);
  const right = Math.min(end, trackWidth);
  const clippedStart = start < left;
  const clippedEnd = end > right;
  const width = right - left;
  const position = { left, width };
  const withHandles = resizable && width >= MIN_RESIZABLE_WIDTH;
  const withGrips = width >= MIN_GRIP_WIDTH;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen(row.id);
  };

  const bar = (
    <div
      className={classes.bar}
      data-timeline-bar={row.id}
      data-clipped-start={clippedStart || undefined}
      data-clipped-end={clippedEnd || undefined}
      role="button"
      tabIndex={0}
      aria-label={t("Open {{title}}, {{dates}}", { title, dates: formatRange(range) })}
      style={position}
      onKeyDown={handleKeyDown}
      {...pointerProps}
    >
      {linkable && !clippedStart && (
        <span
          className={classes.linkDot}
          data-timeline-link="start"
          title={t("Dependencies")}
          aria-hidden
          {...bindLinkDot(row.id, "start")}
        />
      )}
      {withHandles && !clippedStart && (
        <span
          className={classes.barHandle}
          data-timeline-handle="start"
          data-date={showEdgeDates ? formatRange(range, "start") : undefined}
          data-grip={withGrips || undefined}
          aria-hidden
        />
      )}
      <div className={classes.barLabelLayer}>
        <div className={classes.barLabel}>
          <span className={classes.barTitle}>{title}</span>
          {properties.map((property) => (
            <span key={property.id} className={classes.barField}>
              <CardField
                property={property}
                value={systemAccessorFor(property.type)?.(row) ?? row.cells[property.id]}
                pageId={pageId}
                relation={row.relations?.[property.id]}
              />
            </span>
          ))}
        </div>
      </div>
      {withHandles && !clippedEnd && (
        <span
          className={classes.barHandle}
          data-timeline-handle="end"
          data-date={showEdgeDates ? formatRange(range, "end") : undefined}
          data-grip={withGrips || undefined}
          aria-hidden
        />
      )}
      {linkable && !clippedEnd && (
        <span
          className={classes.linkDot}
          data-timeline-link="end"
          title={t("Dependencies")}
          aria-hidden
          {...bindLinkDot(row.id, "end")}
        />
      )}
    </div>
  );

  return (
    <>
      {linkable && <span aria-hidden className={classes.linkHoverArea} style={position} />}
      {bar}
    </>
  );
}

type TimelinePlaceholderProps = {
  range: TimelineRange;
  dayToX: (day: number) => number;
};

export function TimelinePlaceholder({ range, dayToX }: TimelinePlaceholderProps) {
  const left = dayToX(range.startDay);
  return (
    <div
      className={classes.placeholder}
      data-timeline-placeholder
      style={{ left, width: dayToX(range.endDay) - left }}
    />
  );
}
