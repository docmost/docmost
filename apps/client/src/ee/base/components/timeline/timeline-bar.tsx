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
  formatRange,
  onOpen,
}: TimelineBarProps) {
  const { t } = useTranslation();

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen(row.id);
  };

  return (
    <div
      className={classes.bar}
      data-timeline-bar={row.id}
      role="button"
      tabIndex={0}
      aria-label={t("Open {{title}}, {{dates}}", { title, dates: formatRange(range) })}
      style={{
        left: dayToX(range.startDay),
        width: dayToX(range.endDay) - dayToX(range.startDay),
      }}
      onClick={() => onOpen(row.id)}
      onKeyDown={handleKeyDown}
    >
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
  );
}
