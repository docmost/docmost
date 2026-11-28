import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { dateKindOfProperty } from "@docmost/base-formula/client";
import {
  IBase,
  IBaseProperty,
  IBaseRow,
  IBaseView,
  TimelineZoom,
} from "@/ee/base/types/base.types";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import { useCreateRowMutation } from "@/ee/base/queries/base-row-query";
import {
  DEFAULT_TIMELINE_ZOOM,
  TIMELINE_SCALES,
  ymdToDay,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";
import {
  resolveTimelineSource,
  type TimelineDateSource,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import { dateTypeOptionsOf, resolveTimeFormat } from "@/ee/base/utils/date-format";
import { orderProperties } from "@/ee/base/utils/property-order";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import { useRowDetailModal } from "@/ee/base/hooks/use-row-detail-modal";
import { CalendarFrame } from "@/ee/base/components/calendar/calendar-frame";
import { CalendarEmptyState } from "@/ee/base/components/calendar/calendar-empty-state";
import { TimelineHeader } from "@/ee/base/components/timeline/timeline-header";
import { TimelineAxis } from "@/ee/base/components/timeline/timeline-axis";
import {
  TimelineShowTableButton,
  TimelineTableHeader,
} from "@/ee/base/components/timeline/timeline-table-panel";
import { TimelineNewRow, TimelineRow } from "@/ee/base/components/timeline/timeline-row";
import {
  todayMarkerDay,
  useTimelineViewport,
} from "@/ee/base/components/timeline/use-timeline-viewport";
import {
  TIMELINE_AXIS_HEIGHT,
  TIMELINE_BAR_HEIGHT,
  TIMELINE_DEFAULT_TABLE_WIDTH,
  TIMELINE_MAX_TABLE_WIDTH,
  TIMELINE_MIN_TABLE_WIDTH,
  TIMELINE_PROPERTY_COLUMN_WIDTH,
  TIMELINE_ROW_HEIGHT,
} from "@/ee/base/components/timeline/timeline.constants";
import classes from "@/ee/base/styles/timeline.module.css";

const OVERSCAN = 10;
const FETCH_AHEAD_ROWS = 20;
const STEP_FRACTION = 0.8;
const REVEAL_LEAD_PX = 32;
const TABLE_SHARE_LIMIT = 0.6;
const TITLE_MIN_WIDTH = 120;
const NEW_ROW_KEY = "new";
const MS_PER_DAY = 86_400_000;
const MINUTE_MS = 60_000;

const estimateRowSize = () => TIMELINE_ROW_HEIGHT;
const weekdayOf = (day: number) => (((Math.floor(day) + 4) % 7) + 7) % 7;

export type BaseTimelineProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  rows: IBaseRow[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onFetchNextPage: () => void;
  editable: boolean;
  embedded?: boolean;
};

export function BaseTimeline(props: BaseTimelineProps) {
  const { base, view, pageId, embedded } = props;
  const datePropertyId = view.config?.timeline?.datePropertyId;
  const endPropertyId = view.config?.timeline?.endPropertyId;
  const source = useMemo(
    () => resolveTimelineSource(base.properties, { datePropertyId, endPropertyId }),
    [base.properties, datePropertyId, endPropertyId],
  );

  if (!source) {
    return (
      <CalendarFrame embedded={embedded}>
        <CalendarEmptyState variant="timeline" base={base} view={view} pageId={pageId} />
      </CalendarFrame>
    );
  }
  return <TimelineView {...props} source={source} />;
}

type TimelineViewProps = BaseTimelineProps & { source: TimelineDateSource };

function TimelineView({
  base,
  view,
  pageId,
  rows,
  hasNextPage,
  isFetchingNextPage,
  onFetchNextPage,
  editable,
  embedded,
  source,
}: TimelineViewProps) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const { today, timeZone, weekStart } = useViewerDateContext();
  const queryClient = useQueryClient();
  const createRow = useCreateRowMutation().mutate;
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const config = view.config?.timeline;

  const [localZoom, setLocalZoom] = useState<TimelineZoom | null>(null);
  const scale =
    TIMELINE_SCALES[localZoom ?? config?.zoom ?? DEFAULT_TIMELINE_ZOOM] ??
    TIMELINE_SCALES[DEFAULT_TIMELINE_ZOOM];
  const { pxPerDay } = scale;
  const [localShowTable, setLocalShowTable] = useState<boolean | null>(null);
  const showTable = localShowTable ?? config?.showTable ?? true;

  const [scrollerWidth, setScrollerWidth] = useState(0);
  const maxTableWidth = Math.max(
    TIMELINE_MIN_TABLE_WIDTH,
    Math.min(TIMELINE_MAX_TABLE_WIDTH, scrollerWidth * TABLE_SHARE_LIMIT),
  );
  const tableWidth = showTable
    ? Math.min(
        Math.max(config?.tableWidth ?? TIMELINE_DEFAULT_TABLE_WIDTH, TIMELINE_MIN_TABLE_WIDTH),
        maxTableWidth,
      )
    : 0;
  const trackViewportWidth = Math.max(scrollerWidth - tableWidth, 0);

  const {
    scrollerRef,
    originDay,
    trackWidth,
    dayToX,
    subscribeVisible,
    getVisibleDays,
    scrollToDay,
    centerDay,
  } = useTimelineViewport({ viewId: view.id, scale, trackViewportWidth });

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const measure = () => setScrollerWidth(scroller.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scrollerRef]);

  const titleProperty = useMemo(() => base.properties.find((p) => p.isPrimary), [base.properties]);
  const visiblePropertyIds = view.config?.visiblePropertyIds;
  const propertyOrder = view.config?.propertyOrder;
  const barProperties = useMemo(() => {
    const visibleIds = visiblePropertyIds ?? [];
    return orderProperties(
      base.properties.filter((p) => visibleIds.includes(p.id) && !p.isPrimary),
      propertyOrder,
    );
  }, [base.properties, visiblePropertyIds, propertyOrder]);
  const tablePropertyIds = config?.tablePropertyIds;
  const tableProperties = useMemo(
    () =>
      (tablePropertyIds ?? [])
        .map((id) => base.properties.find((p) => p.id === id))
        .filter((p): p is IBaseProperty => !!p && !p.isPrimary),
    [base.properties, tablePropertyIds],
  );

  const kind = dateKindOfProperty(source.start.type, source.start.typeOptions);
  const timeFormat = resolveTimeFormat(dateTypeOptionsOf(source.start.typeOptions).timeFormat, locale);
  const rangeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
        ...(kind === "datetime" ? { hour: "numeric", minute: "2-digit", hour12: timeFormat === "12h" } : {}),
        timeZone: "UTC",
      }),
    [locale, kind, timeFormat],
  );
  const formatRange = useCallback(
    (range: TimelineRange) => {
      const lastDay = kind === "datetime" ? range.endDay : Math.ceil(range.endDay) - 1;
      return rangeFormat.formatRange(
        new Date(range.startDay * MS_PER_DAY),
        new Date(lastDay * MS_PER_DAY),
      );
    },
    [rangeFormat, kind],
  );

  const { openRow } = useRowDetailModal(pageId);
  const openRowRef = useRef(openRow);
  useLayoutEffect(() => {
    openRowRef.current = openRow;
  });
  const handleOpen = useCallback((rowId: string) => openRowRef.current(rowId), []);

  const creatingRef = useRef(false);
  const handleCreate = useCallback(() => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    createRow(
      { pageId },
      {
        onSuccess: (row) => {
          queryClient.setQueryData(["base-row", pageId, row.id], row);
          openRowRef.current(row.id);
        },
        onSettled: () => {
          creatingRef.current = false;
        },
      },
    );
  }, [createRow, pageId, queryClient]);

  const handleZoomChange = useCallback(
    (zoom: TimelineZoom) => {
      if (editable) updateTimelineConfig({ zoom });
      else setLocalZoom(zoom);
    },
    [editable, updateTimelineConfig],
  );
  const handleShowTableChange = useCallback(
    (next: boolean) => {
      if (editable) updateTimelineConfig({ showTable: next });
      else setLocalShowTable(next);
    },
    [editable, updateTimelineConfig],
  );
  const hideTable = useCallback(() => handleShowTableChange(false), [handleShowTableChange]);
  const showTableAgain = useCallback(() => handleShowTableChange(true), [handleShowTableChange]);

  const handleStep = useCallback(
    (direction: 1 | -1) =>
      scrollToDay(
        centerDay() + (direction * STEP_FRACTION * trackViewportWidth) / pxPerDay,
        "center",
        true,
      ),
    [scrollToDay, centerDay, trackViewportWidth, pxPerDay],
  );
  const handleToday = useCallback(
    () => scrollToDay(todayMarkerDay(scale, today, timeZone), "center", true),
    [scrollToDay, scale, today, timeZone],
  );
  const handleReveal = useCallback(
    (range: TimelineRange) => scrollToDay(range.startDay - REVEAL_LEAD_PX / pxPerDay, "start", true),
    [scrollToDay, pxPerDay],
  );

  const getItemKey = useCallback((index: number) => rows[index]?.id ?? NEW_ROW_KEY, [rows]);
  const virtualizer = useVirtualizer({
    count: rows.length + (editable ? 1 : 0),
    getScrollElement: () => scrollerRef.current,
    estimateSize: estimateRowSize,
    overscan: OVERSCAN,
    scrollMargin: TIMELINE_AXIS_HEIGHT,
    getItemKey,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].index : -1;

  const fetchedAtRef = useRef(0);
  useEffect(() => {
    if (rows.length < fetchedAtRef.current) fetchedAtRef.current = 0;
    if (!hasNextPage || isFetchingNextPage) return;
    if (lastIndex < rows.length - FETCH_AHEAD_ROWS || rows.length <= fetchedAtRef.current) return;
    fetchedAtRef.current = rows.length;
    onFetchNextPage();
  }, [lastIndex, rows.length, hasNextPage, isFetchingNextPage, onFetchNextPage]);

  const canvasStyle = {
    width: tableWidth + trackWidth,
    "--timeline-row-height": `${TIMELINE_ROW_HEIGHT}px`,
    "--timeline-axis-height": `${TIMELINE_AXIS_HEIGHT}px`,
    "--timeline-bar-height": `${TIMELINE_BAR_HEIGHT}px`,
    "--timeline-table-width": `${tableWidth}px`,
    "--timeline-table-columns": [
      `minmax(${TITLE_MIN_WIDTH}px, 1fr)`,
      ...tableProperties.map(() => `${TIMELINE_PROPERTY_COLUMN_WIDTH}px`),
    ].join(" "),
  } as React.CSSProperties;

  return (
    <CalendarFrame
      embedded={embedded}
      busy={isFetchingNextPage}
      header={
        <TimelineHeader
          scale={scale}
          locale={locale}
          subscribeVisible={subscribeVisible}
          getVisibleDays={getVisibleDays}
          onZoomChange={handleZoomChange}
          onStep={handleStep}
          onToday={handleToday}
        />
      }
    >
      <div ref={scrollerRef} className={classes.scroller} data-timeline-scroller>
        {trackViewportWidth > 0 && (
          <div
            className={classes.canvas}
            style={canvasStyle}
            data-table-hidden={showTable ? undefined : true}
          >
            <div className={classes.axisRow} data-timeline-axis>
              {showTable ? (
                <TimelineTableHeader
                  titleProperty={titleProperty}
                  properties={tableProperties}
                  onHide={hideTable}
                />
              ) : (
                <TimelineShowTableButton onShow={showTableAgain} />
              )}
              <TimelineAxis
                scale={scale}
                originDay={originDay}
                trackWidth={trackWidth}
                viewportDays={trackViewportWidth / pxPerDay}
                subscribeVisible={subscribeVisible}
                getVisibleDays={getVisibleDays}
                locale={locale}
                weekStart={weekStart}
                todayDay={ymdToDay(today)}
                hour12={timeFormat === "12h"}
              />
            </div>
            <div className={classes.body}>
              <TimelineBackground
                scale={scale}
                originDay={originDay}
                trackWidth={trackWidth}
                weekStart={weekStart}
                today={today}
                timeZone={timeZone}
              />
              <div className={classes.rows} style={{ height: virtualizer.getTotalSize() }}>
                {virtualItems.map((item) => {
                  const top = item.start - TIMELINE_AXIS_HEIGHT;
                  const row = rows[item.index];
                  if (!row) {
                    return (
                      <TimelineNewRow
                        key={NEW_ROW_KEY}
                        top={top}
                        showTable={showTable}
                        onCreate={handleCreate}
                      />
                    );
                  }
                  return (
                    <TimelineRow
                      key={row.id}
                      row={row}
                      top={top}
                      source={source}
                      timeZone={timeZone}
                      dayToX={dayToX}
                      titleProperty={titleProperty}
                      barProperties={barProperties}
                      tableProperties={tableProperties}
                      showTable={showTable}
                      pageId={pageId}
                      subscribeVisible={subscribeVisible}
                      getVisibleDays={getVisibleDays}
                      formatRange={formatRange}
                      onOpen={handleOpen}
                      onReveal={handleReveal}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </CalendarFrame>
  );
}

type TimelineBackgroundProps = {
  scale: TimelineScale;
  originDay: number;
  trackWidth: number;
  weekStart: number;
  today: string;
  timeZone: string;
};

const TimelineBackground = memo(function TimelineBackground({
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
