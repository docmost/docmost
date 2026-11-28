import { memo, useMemo, useSyncExternalStore } from "react";
import { ActionIcon } from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";
import {
  offscreenSide,
  readTimelineRange,
  type TimelineDateSource,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import type { TimelineVisibleDays } from "@/ee/base/components/timeline/use-timeline-viewport";
import { TimelineBar } from "@/ee/base/components/timeline/timeline-bar";
import { TimelineTableCell } from "@/ee/base/components/timeline/timeline-table-panel";
import classes from "@/ee/base/styles/timeline.module.css";

type TimelineRowProps = {
  row: IBaseRow;
  top: number;
  source: TimelineDateSource;
  timeZone: string;
  dayToX: (day: number) => number;
  trackWidth: number;
  titleProperty: IBaseProperty | undefined;
  barProperties: IBaseProperty[];
  tableProperties: IBaseProperty[];
  showTable: boolean;
  pageId: string;
  subscribeVisible: (listener: () => void) => () => void;
  getVisibleDays: () => TimelineVisibleDays;
  formatRange: (range: TimelineRange) => string;
  onOpen: (rowId: string) => void;
  onReveal: (range: TimelineRange) => void;
};

export const TimelineRow = memo(function TimelineRow({
  row,
  top,
  source,
  timeZone,
  dayToX,
  trackWidth,
  titleProperty,
  barProperties,
  tableProperties,
  showTable,
  pageId,
  subscribeVisible,
  getVisibleDays,
  formatRange,
  onOpen,
  onReveal,
}: TimelineRowProps) {
  const { t } = useTranslation();
  const range = useMemo(() => readTimelineRange(row, source, timeZone), [row, source, timeZone]);
  const side = useSyncExternalStore(subscribeVisible, () => {
    const visible = getVisibleDays();
    return offscreenSide(range, visible.startDay, visible.endDay);
  });
  const value = titleProperty ? row.cells[titleProperty.id] : undefined;
  const title = typeof value === "string" && value ? value : t("Untitled");

  const reveal = side && (
    <span className={side === "left" ? classes.trackStart : classes.trackEnd}>
      <ActionIcon
        variant="default"
        size="sm"
        aria-label={t("Scroll to {{name}}", { name: title })}
        onClick={() => onReveal(range)}
      >
        {side === "left" ? <IconArrowLeft size={14} /> : <IconArrowRight size={14} />}
      </ActionIcon>
    </span>
  );

  return (
    <div
      className={classes.row}
      data-timeline-row={row.id}
      data-offscreen={side ?? undefined}
      style={{ top }}
    >
      {showTable && (
        <TimelineTableCell
          row={row}
          title={title}
          properties={tableProperties}
          pageId={pageId}
          onOpen={onOpen}
        />
      )}
      <div className={classes.track}>
        {side === "left" && reveal}
        {range && (
          <TimelineBar
            row={row}
            range={range}
            title={title}
            properties={barProperties}
            pageId={pageId}
            dayToX={dayToX}
            trackWidth={trackWidth}
            formatRange={formatRange}
            onOpen={onOpen}
          />
        )}
        {side === "right" && reveal}
      </div>
    </div>
  );
});

type TimelineNewRowProps = {
  top: number;
  showTable: boolean;
  onCreate: () => void;
};

export const TimelineNewRow = memo(function TimelineNewRow({
  top,
  showTable,
  onCreate,
}: TimelineNewRowProps) {
  const { t } = useTranslation();
  const button = (
    <button type="button" className={classes.newRowButton} onClick={onCreate}>
      <IconPlus size={14} aria-hidden />
      <span>{t("New")}</span>
    </button>
  );
  return (
    <div className={classes.row} data-timeline-row="new" style={{ top }}>
      {showTable && <div className={classes.tableCell}>{button}</div>}
      <div className={classes.track}>
        {!showTable && <span className={classes.trackStart}>{button}</span>}
      </div>
    </div>
  );
});
