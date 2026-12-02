import { useMemo } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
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
  createDependencyRowsReader,
  findLoopEdges,
  indexDependencyEdges,
  layoutDependencies,
  rowsWithMoreLinks,
  type TimelineDependencyLayout,
} from "@/ee/base/services/timeline-dependencies";

const FULL_LIST_LIMIT = 100;
const NO_ROWS: IBaseRow[] = [];

type TimelineFullList = { rowId: string; rows: RelationPreviewRow[] };

type UseTimelineDependenciesArgs = {
  rows: IBaseRow[];
  firstIndex: number;
  lastIndex: number;
  source: TimelineDateSource;
  timeZone: string;
  dayToX: (day: number) => number;
  property: IBaseProperty | undefined;
  pageId: string;
  preview: { rowId: string; range: TimelineRange } | null;
};

const loadedFullLists = (results: UseQueryResult<TimelineFullList>[]) =>
  results.flatMap((result) => (result.data ? [result.data] : []));

export function useTimelineDependencies({
  rows,
  firstIndex,
  lastIndex,
  source,
  timeZone,
  dayToX,
  property,
  pageId,
  preview,
}: UseTimelineDependenciesArgs): TimelineDependencyLayout | null {
  const propertyId = property?.id ?? "";
  const inversePropertyId =
    (property?.typeOptions as Partial<RelationTypeOptions> | undefined)?.inversePropertyId ?? null;
  // without a dependency property every step below runs on no rows and stays memoized
  const linkedRows = property ? rows : NO_ROWS;

  const overflowRowIds = useMemo(
    () => rowsWithMoreLinks(linkedRows.slice(firstIndex, lastIndex + 1), propertyId),
    [linkedRows, firstIndex, lastIndex, propertyId],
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
  const fullListsById = useMemo(
    () => new Map(fullLists.map((list) => [list.rowId, list.rows])),
    [fullLists],
  );

  // a fresh reader per property and date source, so every row is read again when either changes
  const readDependencyRows = useMemo(
    () =>
      createDependencyRowsReader({
        propertyId,
        inversePropertyId,
        readRange: (row) => readTimelineRange(row, source, timeZone),
      }),
    [propertyId, inversePropertyId, source, timeZone],
  );
  const { indexById, dated, ranges, edges, titles } = useMemo(
    () => readDependencyRows(linkedRows, fullListsById),
    [readDependencyRows, linkedRows, fullListsById],
  );
  const loopEdges = useMemo(() => findLoopEdges(edges), [edges]);
  const linkIndex = useMemo(
    () => indexDependencyEdges(edges, indexById, dated),
    [edges, indexById, dated],
  );

  return useMemo(() => {
    if (!property) return null;
    const layout = layoutDependencies({
      index: linkIndex,
      ranges,
      preview,
      titles,
      firstIndex,
      lastIndex,
      dayToX,
      loopEdges,
    });
    // late arrows come last so a clash paints, and takes the pointer, over a shared line
    const arrows = [...layout.arrows.filter((arrow) => !arrow.late), ...layout.arrows.filter((arrow) => arrow.late)];
    return { ...layout, arrows };
  }, [property, linkIndex, ranges, preview, titles, firstIndex, lastIndex, dayToX, loopEdges]);
}
