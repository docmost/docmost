import { memo, useMemo } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  IBaseProperty,
  IBaseRow,
  RelationPreviewRow,
  RelationTypeOptions,
} from "@/ee/base/types/base.types";
import { listRelationRows } from "@/ee/base/services/base-relation-service";
import {
  readTimelineRange,
  type TimelineDateSource,
  type TimelineRange,
} from "@/ee/base/services/timeline-adapter";
import {
  collectDependencyEdges,
  findLoopEdges,
  layoutDependencies,
  rowsWithMoreLinks,
  stubPath,
  type TimelineDependencyLayout,
} from "@/ee/base/services/timeline-dependencies";
import classes from "@/ee/base/styles/timeline.module.css";

const FULL_LIST_LIMIT = 100;

type TimelineFullList = { rowId: string; rows: RelationPreviewRow[] };

const loadedFullLists = (results: UseQueryResult<TimelineFullList>[]) =>
  results.flatMap((result) => (result.data ? [result.data] : []));

type TimelineDependencyLayerProps = {
  rows: IBaseRow[];
  firstIndex: number;
  lastIndex: number;
  source: TimelineDateSource;
  timeZone: string;
  dayToX: (day: number) => number;
  trackWidth: number;
  height: number;
  property: IBaseProperty;
  pageId: string;
  preview: { rowId: string; range: TimelineRange } | null;
  editable: boolean;
};

export const TimelineDependencyLayer = memo(function TimelineDependencyLayer({
  rows,
  firstIndex,
  lastIndex,
  source,
  timeZone,
  dayToX,
  trackWidth,
  height,
  property,
  pageId,
  preview,
  editable,
}: TimelineDependencyLayerProps) {
  const { t } = useTranslation();
  const propertyId = property.id;
  const inversePropertyId =
    (property.typeOptions as Partial<RelationTypeOptions> | undefined)?.inversePropertyId ?? null;

  const overflowRowIds = useMemo(
    () => rowsWithMoreLinks(rows.slice(firstIndex, lastIndex + 1), propertyId),
    [rows, firstIndex, lastIndex, propertyId],
  );
  const fullListQueries = useMemo(
    () =>
      overflowRowIds.map((rowId) => ({
        queryKey: ["base-relations", "list", pageId, rowId, propertyId, "", "timeline"],
        queryFn: async (): Promise<TimelineFullList> => {
          const page = await listRelationRows({ pageId, rowId, propertyId, limit: FULL_LIST_LIMIT });
          return { rowId, rows: page.items };
        },
        // link edits made while the row was out of the window only mark its list stale
        refetchOnMount: true,
      })),
    [overflowRowIds, pageId, propertyId],
  );
  const fullLists = useQueries({ queries: fullListQueries, combine: loadedFullLists });

  const edges = useMemo(() => {
    const blockerIds = new Map(fullLists.map((list) => [list.rowId, list.rows.map((linked) => linked.id)]));
    return collectDependencyEdges(rows, propertyId, inversePropertyId, blockerIds);
  }, [rows, propertyId, inversePropertyId, fullLists]);
  const loopEdges = useMemo(() => findLoopEdges(edges), [edges]);
  const titles = useMemo(() => {
    const byId = new Map<string, string>();
    const note = (linked: RelationPreviewRow[] = []) =>
      linked.forEach(({ id, title }) => byId.set(id, title));
    for (const row of rows) {
      note(row.relations?.[propertyId]?.rows);
      if (inversePropertyId) note(row.relations?.[inversePropertyId]?.rows);
    }
    fullLists.forEach((list) => note(list.rows));
    return byId;
  }, [rows, propertyId, inversePropertyId, fullLists]);
  const indexById = useMemo(() => new Map(rows.map((row, index) => [row.id, index])), [rows]);
  const savedRanges = useMemo(
    () => new Map(rows.map((row) => [row.id, readTimelineRange(row, source, timeZone)])),
    [rows, source, timeZone],
  );
  const ranges = useMemo(
    () =>
      preview && savedRanges.has(preview.rowId)
        ? new Map(savedRanges).set(preview.rowId, preview.range)
        : savedRanges,
    [savedRanges, preview],
  );
  const { arrows, trunks, stubs } = useMemo(
    () =>
      layoutDependencies({ edges, indexById, ranges, titles, firstIndex, lastIndex, dayToX, loopEdges }),
    [edges, indexById, ranges, titles, firstIndex, lastIndex, dayToX, loopEdges],
  );

  const renderArrow = (arrow: TimelineDependencyLayout["arrows"][number]) => (
    <g
      key={arrow.key}
      className={classes.dependencyArrow}
      data-timeline-arrow={arrow.key}
      data-late={arrow.late || undefined}
    >
      {editable && <path className={classes.dependencyHit} d={arrow.d} />}
      <path className={classes.dependencyLine} d={arrow.d} />
    </g>
  );

  return (
    <svg
      className={classes.dependencyLayer}
      width={trackWidth}
      height={height}
      aria-hidden
      data-timeline-dependencies
    >
      {trunks.map((trunk) => (
        <path
          key={trunk.key}
          className={classes.dependencyLine}
          d={trunk.d}
          data-timeline-trunk={trunk.key}
        />
      ))}
      {arrows.filter((arrow) => !arrow.late).map(renderArrow)}
      {arrows.filter((arrow) => arrow.late).map(renderArrow)}
      {stubs.map((stub) => {
        const range = ranges.get(stub.rowId)!;
        const x = dayToX(stub.side === "start" ? range.startDay : range.endDay);
        const d = stubPath(indexById.get(stub.rowId)!, x, stub.side, stub.direction);
        const title = stub.title || t("Untitled");
        return (
          <g key={stub.key} data-timeline-stub={stub.key}>
            <title>
              {stub.side === "start"
                ? t("Waiting on {{title}}", { title })
                : t("{{title}} is waiting on this", { title })}
            </title>
            <path className={classes.dependencyHit} d={d} />
            <path className={classes.dependencyLine} d={d} />
          </g>
        );
      })}
    </svg>
  );
});
