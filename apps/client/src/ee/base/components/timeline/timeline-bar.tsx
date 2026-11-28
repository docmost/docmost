import { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";
import { systemAccessorFor } from "@/ee/base/property-types/property-type.registry";
import { CardField } from "@/ee/base/components/kanban/card-field/card-field";
import classes from "@/ee/base/styles/timeline.module.css";

type TimelineBarProps = {
  row: IBaseRow;
  range: TimelineRange;
  title: string;
  properties: IBaseProperty[];
  pageId: string;
  dayToX: (day: number) => number;
  trackWidth: number;
  formatRange: (range: TimelineRange) => string;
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
  onOpen,
}: TimelineBarProps) {
  const { t } = useTranslation();
  const start = dayToX(range.startDay);
  const end = dayToX(range.endDay);
  if (end <= 0 || start >= trackWidth) return null;
  const left = Math.max(start, 0);
  const right = Math.min(end, trackWidth);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen(row.id);
  };

  return (
    <div
      className={classes.bar}
      data-timeline-bar={row.id}
      data-clipped-start={start < left || undefined}
      data-clipped-end={end > right || undefined}
      role="button"
      tabIndex={0}
      aria-label={t("Open {{title}}, {{dates}}", { title, dates: formatRange(range) })}
      style={{ left, width: right - left }}
      onClick={() => onOpen(row.id)}
      onKeyDown={handleKeyDown}
    >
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
    </div>
  );
}
