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
  collectDependencyEdges,
  findLoopEdges,
  layoutDependencies,
  rowsWithMoreLinks,
  stubShape,
  type TimelineDependencyLayout,
} from "@/ee/base/services/timeline-dependencies";

const FULL_LIST_LIMIT = 100;
const NO_ROWS: IBaseRow[] = [];

type TimelineFullList = { rowId: string; rows: RelationPreviewRow[] };

type TimelineDependencyStub = TimelineDependencyLayout["stubs"][number] & ReturnType<typeof stubShape>;

export type TimelineDependencyShapes = {
  arrows: TimelineDependencyLayout["arrows"];
  trunks: TimelineDependencyLayout["trunks"];
  stubs: TimelineDependencyStub[];
};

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
}: UseTimelineDependenciesArgs): TimelineDependencyShapes | null {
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

  const edges = useMemo(() => {
    const blockerIds = new Map(fullLists.map((list) => [list.rowId, list.rows.map((linked) => linked.id)]));
    return collectDependencyEdges(linkedRows, propertyId, inversePropertyId, blockerIds);
  }, [linkedRows, propertyId, inversePropertyId, fullLists]);
  const loopEdges = useMemo(() => findLoopEdges(edges), [edges]);
  const titles = useMemo(() => {
    const byId = new Map<string, string>();
    const note = (linked: RelationPreviewRow[] = []) =>
      linked.forEach(({ id, title }) => byId.set(id, title));
    for (const row of linkedRows) {
      note(row.relations?.[propertyId]?.rows);
      if (inversePropertyId) note(row.relations?.[inversePropertyId]?.rows);
    }
    fullLists.forEach((list) => note(list.rows));
    return byId;
  }, [linkedRows, propertyId, inversePropertyId, fullLists]);
  const indexById = useMemo(
    () => new Map(linkedRows.map((row, index) => [row.id, index])),
    [linkedRows],
  );
  const savedRanges = useMemo(
    () => new Map(linkedRows.map((row) => [row.id, readTimelineRange(row, source, timeZone)])),
    [linkedRows, source, timeZone],
  );
  const ranges = useMemo(
    () =>
      preview && savedRanges.has(preview.rowId)
        ? new Map(savedRanges).set(preview.rowId, preview.range)
        : savedRanges,
    [savedRanges, preview],
  );

  return useMemo(() => {
    if (!property) return null;
    const layout = layoutDependencies({ edges, indexById, ranges, titles, firstIndex, lastIndex, dayToX, loopEdges });
    return {
      // late arrows come last so a clash paints, and takes the pointer, over a shared line
      arrows: [...layout.arrows.filter((arrow) => !arrow.late), ...layout.arrows.filter((arrow) => arrow.late)],
      trunks: layout.trunks,
      stubs: layout.stubs.map((stub) => {
        const range = ranges.get(stub.rowId)!;
        const x = dayToX(stub.side === "start" ? range.startDay : range.endDay);
        return { ...stub, ...stubShape(indexById.get(stub.rowId)!, x, stub.side, stub.direction) };
      }),
    };
  }, [property, edges, indexById, ranges, titles, firstIndex, lastIndex, dayToX, loopEdges]);
}
