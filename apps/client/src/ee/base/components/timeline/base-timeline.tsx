import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAtom } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { ReorderTimelineRow } from "./timeline-row-reorder";
import * as liveRegion from "@atlaskit/pragmatic-drag-and-drop-live-region";
import { dateKindOfProperty, type DateKind } from "@docmost/base-formula/client";
import {
  IBase,
  IBaseProperty,
  IBaseRow,
  IBaseView,
  TimelineZoom,
} from "@/ee/base/types/base.types";
import {
  timelineLocalSettingsAtomFamily,
  type TimelineLocalSettings,
} from "@/ee/base/atoms/base-atoms";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import {
  useCreateRowMutation,
  useRescheduleRowMutation,
  useUpdateRowMutation,
} from "@/ee/base/queries/base-row-query";
import { useUpdateRelationLinksMutation } from "@/ee/base/queries/base-relation-query";
import {
  DEFAULT_TIMELINE_ZOOM,
  TIMELINE_SCALES,
  ymdToDay,
} from "@/ee/base/services/timeline-scale";
import {
  isTimelineSourceEditable,
  rangeToCells,
  resolveTimelineSource,
  timelineRowTitle,
  type TimelineDateSource,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import type { TimelineDependencyEdge } from "@/ee/base/services/timeline-dependencies";
import {
  dateTypeOptionsOf,
  resolveTimeFormat,
  type TimeFormat,
} from "@/ee/base/utils/date-format";
import { orderProperties } from "@/ee/base/utils/property-order";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import { useRowDetailModal } from "@/ee/base/hooks/use-row-detail-modal";
import { useEscapeClose } from "@/ee/base/hooks/use-escape-close";
import { CalendarFrame } from "@/ee/base/components/calendar/calendar-frame";
import { CalendarEmptyState } from "@/ee/base/components/calendar/calendar-empty-state";
import { TimelineHeader } from "@/ee/base/components/timeline/timeline-header";
import { TimelineDependencySettings } from "@/ee/base/components/timeline/timeline-dependency-settings";
import { TimelineAxis } from "@/ee/base/components/timeline/timeline-axis";
import { TimelineBackground } from "@/ee/base/components/timeline/timeline-background";
import {
  TimelineDependencyHitLayer,
  TimelineDependencyLayer,
} from "@/ee/base/components/timeline/timeline-dependency-layer";
import { useTimelineDependencies } from "@/ee/base/components/timeline/use-timeline-dependencies";
import {
  TimelineShowTableButton,
  TimelineTableHeader,
  TimelineTableResizer,
} from "@/ee/base/components/timeline/timeline-table-panel";
import { TimelineNewRow, TimelineRow } from "@/ee/base/components/timeline/timeline-row";
import type { FormatTimelineRange } from "@/ee/base/components/timeline/timeline-bar";
import {
  todayMarkerDay,
  useTimelineViewport,
} from "@/ee/base/components/timeline/use-timeline-viewport";
import { useTimelineTableWidth } from "@/ee/base/components/timeline/use-timeline-table-width";
import {
  NEW_ROW_ID,
  useTimelineDrag,
  type TimelineDragMode,
} from "@/ee/base/components/timeline/use-timeline-drag";
import { useTimelineUndo } from "@/ee/base/components/timeline/use-timeline-undo";
import { useTimelineLinkDrag, type TimelineLinkSide } from "@/ee/base/components/timeline/use-timeline-link-drag";
import {
  TIMELINE_AXIS_HEIGHT,
  TIMELINE_BAR_HEIGHT,
  TIMELINE_LINK_DOT_SIZE,
  TIMELINE_LINK_GAP,
  TIMELINE_PROPERTY_COLUMN_WIDTH,
  TIMELINE_ROW_HEIGHT,
  TIMELINE_TITLE_MIN_WIDTH,
} from "@/ee/base/components/timeline/timeline.constants";
import classes from "@/ee/base/styles/timeline.module.css";

const OVERSCAN = 10;
const FETCH_AHEAD_ROWS = 20;
const STEP_FRACTION = 0.8;
const REVEAL_LEAD_PX = 32;
const NARROW_SCROLLER_WIDTH = 640;
const MS_PER_DAY = 86_400_000;
const NO_LOCAL_SETTINGS: TimelineLocalSettings = {};
const UNDATED_ROW: Pick<IBaseRow, "cells"> = { cells: {} };

const estimateRowSize = () => TIMELINE_ROW_HEIGHT;

const rangeDateFormat = (locale: string, kind: DateKind | null, timeFormat: TimeFormat, withYear = true) =>
  new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
    ...(kind === "datetime" ? { hour: "numeric", minute: "2-digit", hour12: timeFormat === "12h" } : {}),
    timeZone: "UTC",
  });

export type BaseTimelineProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  rows: IBaseRow[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onFetchNextPage: () => void;
  onRowReorder?: ReorderTimelineRow;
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
  onRowReorder,
  editable,
  embedded,
  source,
}: TimelineViewProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { today, timeZone, weekStart } = useViewerDateContext();
  const queryClient = useQueryClient();
  const createRow = useCreateRowMutation().mutate;
  const updateRow = useUpdateRowMutation().mutate;
  const rescheduleRow = useRescheduleRowMutation().mutate;
  const { showUndo, dismissUndo } = useTimelineUndo({ pageId, viewId: view.id });
  const updateLinks = useUpdateRelationLinksMutation(pageId).mutate;
  const canEdit = editable && isTimelineSourceEditable(source);
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const config = view.config?.timeline;
  const [viewerSettings, setViewerSettings] = useAtom(timelineLocalSettingsAtomFamily(view.id));
  const localSettings = editable ? NO_LOCAL_SETTINGS : viewerSettings;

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
  const dependencyPropertyId = config?.dependencyPropertyId;
  const dependencyProperty = useMemo(
    () => base.properties.find((p) => p.id === dependencyPropertyId && p.type === "relation"),
    [base.properties, dependencyPropertyId],
  );
  const linkPropertyId = editable ? dependencyProperty?.id : undefined;

  const scale =
    TIMELINE_SCALES[localSettings.zoom ?? config?.zoom ?? DEFAULT_TIMELINE_ZOOM] ??
    TIMELINE_SCALES[DEFAULT_TIMELINE_ZOOM];
  const { pxPerDay } = scale;

  const [scrollerSize, setScrollerSize] = useState({ width: 0, height: 0 });
  const narrow = scrollerSize.width < NARROW_SCROLLER_WIDTH;
  const [narrowShowTable, setNarrowShowTable] = useState(false);
  const showTable = narrow
    ? narrowShowTable
    : (localSettings.showTable ?? config?.showTable ?? true);
  const handleTableWidthSave = useCallback(
    (width: number) => {
      if (editable) updateTimelineConfig({ tableWidth: width });
      else setViewerSettings((prev) => ({ ...prev, tableWidth: width }));
    },
    [editable, updateTimelineConfig, setViewerSettings],
  );
  const { tableWidth, maxTableWidth, resizeTable, endTableResize } = useTimelineTableWidth({
    showTable,
    columnCount: tableProperties.length,
    scrollerWidth: scrollerSize.width,
    savedWidth: localSettings.tableWidth ?? config?.tableWidth,
    onSave: handleTableWidthSave,
  });
  const trackViewportWidth = Math.max(scrollerSize.width - tableWidth, 0);

  const {
    scrollerRef,
    originDay,
    trackWidth,
    dayToX,
    xToDay,
    subscribeVisible,
    getVisibleDays,
    scrollToDay,
    centerDay,
  } = useTimelineViewport({ viewId: view.id, scale, trackViewportWidth });

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const measure = () =>
      setScrollerSize((prev) =>
        prev.width === scroller.clientWidth && prev.height === scroller.clientHeight
          ? prev
          : { width: scroller.clientWidth, height: scroller.clientHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scrollerRef]);

  const kind = dateKindOfProperty(source.start.type, source.start.typeOptions);
  const timeFormat = resolveTimeFormat(dateTypeOptionsOf(source.start.typeOptions).timeFormat, locale);
  const endProperty = source.end ?? source.start;
  const endKind = dateKindOfProperty(endProperty.type, endProperty.typeOptions);
  const endTimeFormat = resolveTimeFormat(dateTypeOptionsOf(endProperty.typeOptions).timeFormat, locale);
  const formatRange = useMemo<FormatTimelineRange>(() => {
    const startFormat = rangeDateFormat(locale, kind, timeFormat);
    const endFormat = rangeDateFormat(locale, endKind, endTimeFormat);
    const sameFormat = kind === endKind && (kind !== "datetime" || timeFormat === endTimeFormat);
    const shortStart = rangeDateFormat(locale, kind, timeFormat, false);
    const shortEnd = sameFormat ? shortStart : rangeDateFormat(locale, endKind, endTimeFormat, false);
    return (range, edge) => {
      const start = new Date(range.startDay * MS_PER_DAY);
      if (edge === "start") return shortStart.format(start);
      const lastDay = endKind === "datetime" ? range.endDay : Math.ceil(range.endDay) - 1;
      const end = new Date(lastDay * MS_PER_DAY);
      if (edge === "end") return shortEnd.format(end);
      return sameFormat
        ? startFormat.formatRange(start, end)
        : `${startFormat.format(start)} → ${endFormat.format(end)}`;
    };
  }, [locale, kind, timeFormat, endKind, endTimeFormat]);

  const { openRow } = useRowDetailModal(pageId);
  const openRowRef = useRef(openRow);
  useLayoutEffect(() => {
    openRowRef.current = openRow;
  });
  const handleOpen = useCallback((rowId: string) => openRowRef.current(rowId), []);

  const creatingRef = useRef(false);
  const handleCreate = useCallback(
    (range: TimelineRange | null) => {
      const cells = range ? rangeToCells(range, UNDATED_ROW, source, timeZone) : undefined;
      if (creatingRef.current || cells === null) return;
      creatingRef.current = true;
      createRow(
        { pageId, ...(cells && { cells }) },
        {
          onSuccess: (row) => {
            queryClient.setQueryData(["base-row", pageId, row.id], row);
            if (range) liveRegion.announce(t("Created record for {{date}}", { date: formatRange(range) }));
            openRowRef.current(row.id);
          },
          onSettled: () => {
            creatingRef.current = false;
          },
        },
      );
    },
    [createRow, pageId, queryClient, source, timeZone, t, formatRange],
  );

  const handleCommit = useCallback(
    (row: IBaseRow, range: TimelineRange, mode: TimelineDragMode, onFail: () => void) => {
      const cells = rangeToCells(range, row, source, timeZone);
      if (!cells) return false;
      const title = timelineRowTitle(row, titleProperty) ?? t("Untitled");
      const date = formatRange(range);
      const message =
        mode === "move"
          ? t("Moved {{title}} to {{date}}", { title, date })
          : mode === "create"
            ? t("Scheduled {{title}} for {{date}}", { title, date })
            : t("Resized {{title}} to {{date}}", { title, date });
      dismissUndo();
      if (config?.dependencyPropertyId && config.dependencyShift !== "none") {
        rescheduleRow(
          { pageId, viewId: view.id, rowId: row.id, cells, timeZone },
          {
            onSuccess: (result) => {
              liveRegion.announce(message);
              showUndo(result, title);
              if (result.loop) {
                const loopNoticeId = `timeline-loop-${view.id}`;
                // a notice already showing would keep the earlier task's title
                notifications.hide(loopNoticeId);
                notifications.show({
                  // a notice, not a success, so no tick
                  color: "gray",
                  id: loopNoticeId,
                  message: t("These tasks wait on each other in a loop, so only {{title}} moved.", { title }),
                });
              }
            },
            onError: onFail,
          },
        );
        return true;
      }
      updateRow(
        { pageId, rowId: row.id, cells },
        { onSuccess: () => liveRegion.announce(message), onError: onFail },
      );
      return true;
    },
    [
      source, timeZone, titleProperty, t, formatRange, updateRow, rescheduleRow, pageId, view.id,
      config?.dependencyPropertyId, config?.dependencyShift, dismissUndo, showUndo,
    ],
  );

  const handleZoomChange = useCallback(
    (zoom: TimelineZoom) => {
      if (editable) updateTimelineConfig({ zoom });
      else setViewerSettings((prev) => ({ ...prev, zoom }));
    },
    [editable, updateTimelineConfig, setViewerSettings],
  );
  const handleShowTableChange = useCallback(
    (next: boolean) => {
      if (narrow) setNarrowShowTable(next);
      else if (editable) updateTimelineConfig({ showTable: next });
      else setViewerSettings((prev) => ({ ...prev, showTable: next }));
    },
    [narrow, editable, updateTimelineConfig, setViewerSettings],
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

  const reorder = editable && !view.config?.sorts?.length ? onRowReorder : undefined;
  const { preview, hoverRange, reorderOverlayRef, bindBar, bindTrack, clearHover } = useTimelineDrag({
    scale,
    source,
    xToDay,
    scrollerRef,
    tableWidth,
    editable: canEdit,
    rows,
    onRowReorder: reorder,
    hasNextPage,
    onCommit: handleCommit,
    onCreate: handleCreate,
    onOpen: handleOpen,
  });

  const handleLink = useCallback(
    ({ blockerId, waitingId }: TimelineDependencyEdge) => {
      if (!linkPropertyId) return;
      dismissUndo();
      updateLinks({ rowId: waitingId, propertyId: linkPropertyId, add: [blockerId] });
    },
    [linkPropertyId, updateLinks, dismissUndo],
  );
  const handleUnlink = useCallback(
    ({ blockerId, waitingId }: TimelineDependencyEdge) => {
      if (!linkPropertyId) return;
      dismissUndo();
      updateLinks({ rowId: waitingId, propertyId: linkPropertyId, remove: [blockerId] });
    },
    [linkPropertyId, updateLinks, dismissUndo],
  );
  const [setup, setSetup] = useState<{ rowId: string; side: TimelineLinkSide } | null>(null);
  const openSetup = useCallback((rowId: string, side: TimelineLinkSide) => setSetup({ rowId, side }), []);
  const closeSetup = useCallback(() => setSetup(null), []);
  useEscapeClose(!!setup, closeSetup);
  const { linkPreview, bindLinkDot } = useTimelineLinkDrag({
    scrollerRef,
    tableWidth,
    enabled: editable,
    onLink: handleLink,
    onRequestSetup: editable && !dependencyProperty ? openSetup : undefined,
  });

  const getItemKey = useCallback((index: number) => rows[index]?.id ?? NEW_ROW_ID, [rows]);
  const virtualizer = useVirtualizer({
    count: rows.length + (editable ? 1 : 0),
    getScrollElement: () => scrollerRef.current,
    estimateSize: estimateRowSize,
    overscan: OVERSCAN,
    scrollMargin: TIMELINE_AXIS_HEIGHT,
    getItemKey,
  });
  const virtualItems = virtualizer.getVirtualItems();
  useEffect(() => {
    if (setup && (!editable || !virtualItems.some((item) => rows[item.index]?.id === setup.rowId))) {
      closeSetup();
    }
  }, [setup, editable, virtualItems, rows, closeSetup]);
  const firstIndex = virtualItems.length > 0 ? virtualItems[0].index : 0;
  const lastIndex = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].index : -1;
  const dependencies = useTimelineDependencies({
    rows,
    firstIndex,
    lastIndex,
    source,
    timeZone,
    dayToX,
    property: dependencyProperty,
    pageId,
    preview,
  });

  const revealArrowhead = useCallback((waitingId: string) => {
    const bar = dependencies?.bars.find((bar) => bar.rowId === waitingId);
    const scroller = scrollerRef.current;
    if (!bar || !scroller) return;
    const left = scroller.scrollLeft;
    if (bar.x < left + REVEAL_LEAD_PX || bar.x > left + trackViewportWidth) {
      scrollToDay(xToDay(bar.x - REVEAL_LEAD_PX), "start");
    }
    const visibleHeight = scroller.clientHeight - TIMELINE_AXIS_HEIGHT;
    if (bar.y < scroller.scrollTop) scroller.scrollTop = bar.y;
    else if (bar.y + bar.height > scroller.scrollTop + visibleHeight) {
      scroller.scrollTop = bar.y + bar.height - visibleHeight;
    }
  }, [dependencies, scrollerRef, trackViewportWidth, scrollToDay, xToDay]);

  const fetchedAtRef = useRef(0);
  useEffect(() => {
    if (lastIndex < rows.length - FETCH_AHEAD_ROWS) {
      // A failed page can be retried on the next approach to the boundary.
      fetchedAtRef.current = 0;
      return;
    }
    if (rows.length < fetchedAtRef.current) fetchedAtRef.current = 0;
    if (!hasNextPage || isFetchingNextPage || rows.length === fetchedAtRef.current) return;
    fetchedAtRef.current = rows.length;
    onFetchNextPage();
  }, [lastIndex, rows.length, hasNextPage, isFetchingNextPage, onFetchNextPage]);

  const bodyHeight = Math.max(
    virtualizer.getTotalSize(),
    scrollerSize.height - TIMELINE_AXIS_HEIGHT,
  );
  const canvasStyle = {
    width: tableWidth + trackWidth,
    "--timeline-row-height": `${TIMELINE_ROW_HEIGHT}px`,
    "--timeline-axis-height": `${TIMELINE_AXIS_HEIGHT}px`,
    "--timeline-bar-height": `${TIMELINE_BAR_HEIGHT}px`,
    "--timeline-link-size": `${TIMELINE_LINK_DOT_SIZE}px`,
    "--timeline-link-gap": `${TIMELINE_LINK_GAP}px`,
    "--timeline-table-width": `${tableWidth}px`,
    "--timeline-viewport-height": `${scrollerSize.height}px`,
    "--timeline-table-columns": [
      `minmax(min(${TIMELINE_TITLE_MIN_WIDTH}px, 100%), 1fr)`,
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
                <>
                  <TimelineTableResizer
                    width={tableWidth}
                    maxWidth={maxTableWidth}
                    onResize={resizeTable}
                    onResizeEnd={endTableResize}
                  />
                  <TimelineTableHeader
                    base={base}
                    view={view}
                    pageId={pageId}
                    editable={editable}
                    titleProperty={titleProperty}
                    properties={tableProperties}
                    onHide={hideTable}
                  />
                </>
              ) : (
                <TimelineShowTableButton onShow={showTableAgain} />
              )}
              <TimelineAxis
                scale={scale}
                originDay={originDay}
                trackWidth={trackWidth}
                viewportDays={trackViewportWidth / pxPerDay}
                tableHidden={!showTable}
                subscribeVisible={subscribeVisible}
                getVisibleDays={getVisibleDays}
                locale={locale}
                weekStart={weekStart}
                todayDay={ymdToDay(today)}
                hour12={timeFormat === "12h"}
                range={preview?.range ?? hoverRange?.range ?? null}
                withTime={kind === "datetime"}
              />
            </div>
            <div className={classes.rows} style={{ height: bodyHeight }}>
              <TimelineBackground
                scale={scale}
                originDay={originDay}
                trackWidth={trackWidth}
                weekStart={weekStart}
                today={today}
                timeZone={timeZone}
              />
              {dependencies && (
                <TimelineDependencyLayer
                  dependencies={dependencies}
                  trackWidth={trackWidth}
                  height={bodyHeight}
                />
              )}
              {showTable && <div className={classes.tablePanel} data-timeline-panel />}
              {virtualItems.map((item) => {
                const top = item.start - TIMELINE_AXIS_HEIGHT;
                const row = rows[item.index];
                const rowId = row?.id ?? NEW_ROW_ID;
                const previewRange = preview?.rowId === rowId ? preview.range : null;
                const placeholderRange =
                  hoverRange?.placeholder && hoverRange.rowId === rowId ? hoverRange.range : null;
                if (!row) {
                  return (
                    <TimelineNewRow
                      key={NEW_ROW_ID}
                      top={top}
                      showTable={showTable}
                      editable={canEdit}
                      placeholderRange={previewRange ?? placeholderRange}
                      dayToX={dayToX}
                      bindTrack={bindTrack}
                      clearHover={clearHover}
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
                    trackWidth={trackWidth}
                    titleProperty={titleProperty}
                    barProperties={barProperties}
                    tableProperties={tableProperties}
                    showTable={showTable}
                    pageId={pageId}
                    editable={canEdit}
                    previewRange={previewRange}
                    placeholderRange={placeholderRange}
                    subscribeVisible={subscribeVisible}
                    getVisibleDays={getVisibleDays}
                    formatRange={formatRange}
                    showEdgeDates={!!dependencyProperty && (hoverRange?.rowId === rowId || !!previewRange)}
                    bindBar={bindBar}
                    bindTrack={bindTrack}
                    clearHover={clearHover}
                    linkable={
                      editable &&
                      (!dependencyProperty || row.relations?.[dependencyProperty.id]?.permissions?.canEdit === true)
                    }
                    dependencySetup={
                      editable && setup?.rowId === row.id
                        ? {
                            side: setup.side,
                            onClose: closeSetup,
                            content: <TimelineDependencySettings base={base} view={view} pageId={pageId} showSetupHint />,
                          }
                        : undefined
                    }
                    bindLinkDot={bindLinkDot}
                    onOpen={handleOpen}
                    onReveal={handleReveal}
                  />
                );
              })}
              {dependencies && (
                <TimelineDependencyHitLayer
                  dependencies={dependencies}
                  trackWidth={trackWidth}
                  height={bodyHeight}
                  editable={editable}
                  linkPreview={linkPreview}
                  onSelect={revealArrowhead}
                  onRemove={handleUnlink}
                />
              )}
              {reorder && <div ref={reorderOverlayRef} className={classes.rowReorderOverlay} aria-hidden inert />}
            </div>
          </div>
        )}
      </div>
    </CalendarFrame>
  );
}
