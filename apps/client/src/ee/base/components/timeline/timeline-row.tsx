import { memo, type ReactNode, useEffect, useMemo, useSyncExternalStore } from "react";
import { ActionIcon, Popover, Stack } from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";
import {
  offscreenSide,
  readTimelineRange,
  timelineRowTitle,
  type TimelineDateSource,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import type { TimelineVisibleDays } from "@/ee/base/components/timeline/use-timeline-viewport";
import {
  NEW_ROW_ID,
  type TimelineDrag,
} from "@/ee/base/components/timeline/use-timeline-drag";
import type { TimelineLinkDrag, TimelineLinkSide } from "@/ee/base/components/timeline/use-timeline-link-drag";
import { TimelineBar, TimelinePlaceholder, type FormatTimelineRange } from "@/ee/base/components/timeline/timeline-bar";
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
  editable: boolean;
  previewRange: TimelineRange | null;
  placeholderRange: TimelineRange | null;
  subscribeVisible: (listener: () => void) => () => void;
  getVisibleDays: () => TimelineVisibleDays;
  formatRange: FormatTimelineRange;
  showEdgeDates: boolean;
  bindBar: TimelineDrag["bindBar"];
  bindTrack: TimelineDrag["bindTrack"];
  clearHover: TimelineDrag["clearHover"];
  linkable: boolean;
  dependencySetup?: { side: TimelineLinkSide; content: ReactNode; onClose: () => void };
  bindLinkDot: TimelineLinkDrag["bindLinkDot"];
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
  editable,
  previewRange,
  placeholderRange,
  subscribeVisible,
  getVisibleDays,
  formatRange,
  showEdgeDates,
  bindBar,
  bindTrack,
  clearHover,
  linkable,
  dependencySetup,
  bindLinkDot,
  onOpen,
  onReveal,
}: TimelineRowProps) {
  const { t } = useTranslation();
  useEffect(() => () => clearHover(row.id), [clearHover, row.id]);
  const range = useMemo(() => readTimelineRange(row, source, timeZone), [row, source, timeZone]);
  const shown = range && (previewRange ?? range);
  const side = useSyncExternalStore(subscribeVisible, () => {
    const visible = getVisibleDays();
    return offscreenSide(shown, visible.startDay, visible.endDay);
  });
  const title = timelineRowTitle(row, titleProperty) ?? t("Untitled");
  const placeholder = !range && (previewRange ?? placeholderRange);
  const creatable = editable && !range;

  const reveal = side && (
    <span className={side === "left" ? classes.trackStart : classes.trackEnd}>
      <ActionIcon
        variant="default"
        size="sm"
        aria-label={t("Scroll to {{name}}", { name: title })}
        onClick={() => onReveal(shown)}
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
      <div
        className={classes.track}
        data-timeline-creatable={creatable || undefined}
        {...(creatable ? bindTrack(row) : {})}
      >
        {side === "left" && reveal}
        {shown && (
          <TimelineBar
            row={row}
            range={shown}
            title={title}
            properties={barProperties}
            pageId={pageId}
            dayToX={dayToX}
            trackWidth={trackWidth}
            formatRange={formatRange}
            showEdgeDates={showEdgeDates}
            resizable={editable}
            pointerProps={bindBar(row, range)}
            linkable={linkable}
            bindLinkDot={bindLinkDot}
            onOpen={onOpen}
          />
        )}
        {shown && dependencySetup && (
          <Popover
            opened
            onDismiss={dependencySetup.onClose}
            position="bottom-start"
            preventPositionChangeWhenVisible={false}
            width={300}
            shadow="md"
            trapFocus
            withRoles={false}
          >
            <Popover.Target>
              <span
                aria-hidden
                className={classes.dependencySetupAnchor}
                style={{ left: dayToX(dependencySetup.side === "start" ? shown.startDay : shown.endDay) }}
              />
            </Popover.Target>
            <Popover.Dropdown p="sm" role="dialog" aria-label={t("Dependencies")}>
              <Stack gap={8}>{dependencySetup.content}</Stack>
            </Popover.Dropdown>
          </Popover>
        )}
        {placeholder && <TimelinePlaceholder range={placeholder} dayToX={dayToX} />}
        {side === "right" && reveal}
      </div>
    </div>
  );
});

type TimelineNewRowProps = {
  top: number;
  showTable: boolean;
  editable: boolean;
  placeholderRange: TimelineRange | null;
  dayToX: (day: number) => number;
  bindTrack: TimelineDrag["bindTrack"];
  clearHover: TimelineDrag["clearHover"];
  onCreate: (range: TimelineRange | null) => void;
};

export const TimelineNewRow = memo(function TimelineNewRow({
  top,
  showTable,
  editable,
  placeholderRange,
  dayToX,
  bindTrack,
  clearHover,
  onCreate,
}: TimelineNewRowProps) {
  const { t } = useTranslation();
  useEffect(() => () => clearHover(NEW_ROW_ID), [clearHover]);
  const button = (
    <button type="button" className={classes.newRowButton} onClick={() => onCreate(null)}>
      <IconPlus size={14} aria-hidden />
      <span>{t("New")}</span>
    </button>
  );
  return (
    <div className={classes.row} data-timeline-row={NEW_ROW_ID} style={{ top }}>
      {showTable && <div className={classes.tableCell}>{button}</div>}
      <div
        className={classes.track}
        data-timeline-creatable={editable || undefined}
        {...bindTrack(NEW_ROW_ID)}
      >
        {!showTable && <span className={classes.trackStart}>{button}</span>}
        {placeholderRange && <TimelinePlaceholder range={placeholderRange} dayToX={dayToX} />}
      </div>
    </div>
  );
});
