import { useEffect, useMemo } from "react";
import { isAxiosError } from "axios";
import { getDefaultStore } from "jotai";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  InfiniteData,
  type QueryClient,
  QueryKey,
  hashKey,
} from "@tanstack/react-query";
import {
  createRow,
  updateRow,
  rescheduleRow,
  undoReschedule,
  deleteRow,
  deleteRows,
  getRowInfo,
  listRows,
  reorderRow,
  IBaseRowsPage,
} from "@/ee/base/services/base-service";
import {
  IBase,
  IBaseRow,
  CreateRowInput,
  UpdateRowInput,
  RescheduleRowInput,
  RescheduleRowResult,
  UndoRescheduleInput,
  UndoRescheduleResult,
  DeleteRowInput,
  DeleteRowsInput,
  ReorderRowInput,
  FilterNode,
  ViewSortConfig,
  RowReferences,
  NO_VALUE_CHOICE_ID,
} from "@/ee/base/types/base.types";
import { notifications } from "@mantine/notifications";
import { queryClient } from "@/main";
import { useTranslation } from "react-i18next";
import { getApiErrorMessage } from "@/lib/api-error";
import { useHydrateReferences } from "@/ee/base/reference/reference-store";
import { markRequestIdOutbound } from "@/ee/base/hooks/use-base-socket";
import { v7 as uuid7 } from "uuid";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import type { ViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import { rowsDateKey } from "@/ee/base/queries/rows-date-key";
import { scheduleRowsRefresh } from "@/ee/base/queries/rows-refresh";
import { notifyRowsZone } from "@/ee/base/queries/rows-zone-notice";
import { editingCellAtomFamily } from "@/ee/base/atoms/base-atoms";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import {
  BASE_ROW_MUTATION_KEY,
  beginRowUpdate,
  endRowUpdateChain,
  enqueueRowUpdate,
  getRowUpdateChain,
  invalidateRowReconcile,
  mapCachedRow,
  reconcileRow,
  revertRowUpdate,
  ROW_UPDATE_MUTATION_KEY,
  RowUpdateContext,
} from "@/ee/base/queries/row-update-chain";

type RowCacheContext = {
  snapshots: [readonly unknown[], InfiniteData<IBaseRowsPage> | undefined][];
};

// An empty group filter is the draft-layer's "no predicates" marker (see use-view-draft.ts).
// Strip it at the query boundary to keep request payloads clean and cache keys stable.
export function normalizeFilter(filter: FilterNode | undefined): FilterNode | undefined {
  if (!filter) return undefined;
  if ('children' in filter && filter.children.length === 0) return undefined;
  return filter;
}

// Pre-register the requestId as outbound so the socket echo is suppressed by useBaseSocket.
export function newRequestId(): string {
  const id = uuid7();
  markRequestIdOutbound(id);
  return id;
}

function isFetchingLoadedRows(pageId: string, calendar: boolean) {
  return (
    queryClient.isFetching({
      queryKey: ["base-rows", pageId],
      predicate: (query) =>
        query.state.data !== undefined &&
        (calendar || !query.state.fetchMeta?.fetchMore) &&
        (query.queryKey[2] === "calendar") === calendar,
    }) > 0
  );
}

function cancelLoadedBaseRows(pageId: string) {
  const scope = isFetchingLoadedRows(pageId, false)
    ? "all"
    : isFetchingLoadedRows(pageId, true)
      ? "calendar"
      : undefined;
  if (scope) scheduleRowsRefresh(pageId, scope);
  return queryClient.cancelQueries({
    queryKey: ["base-rows", pageId],
    predicate: (query) => query.state.data !== undefined,
  });
}

function filterPropertyIds(filter: FilterNode | undefined): string[] {
  if (!filter) return [];
  if ("children" in filter) return filter.children.flatMap(filterPropertyIds);
  return [filter.propertyId];
}

const EVERY_EDIT_TYPES = new Set(["formula", "lastEditedAt", "lastEditedBy"]);

// stampsRows false: the change set no Last edited, so formulas and edit stamps stay as they were
type ChangeOptions = { stampsRows?: boolean };

function dependsOnChange(
  referenced: string[],
  changedPropertyIds: readonly string[] | "any",
  base: IBase | undefined,
  { stampsRows = true }: ChangeOptions = {},
): boolean {
  if (referenced.length === 0) return false;
  if (changedPropertyIds === "any") return true;
  return referenced.some((id) => {
    const type = base?.properties?.find((property) => property.id === id)?.type;
    return (
      type === undefined ||
      changedPropertyIds.includes(id) ||
      (stampsRows && EVERY_EDIT_TYPES.has(type))
    );
  });
}

// Calendar membership, ordering and totals come from the window endpoint.
// Return whether a visible window needs a refresh once row writes settle.
export function invalidateAffectedCalendarWindows(
  client: QueryClient,
  pageId: string,
  changedPropertyIds: readonly string[] | "any",
  base?: IBase,
  options?: ChangeOptions,
): boolean {
  const cache = client.getQueryCache();
  let needsRefresh = false;
  for (const query of cache.findAll({ queryKey: ["base-rows", pageId, "calendar"] })) {
    const datePropertyId = query.queryKey[3];
    if (typeof datePropertyId !== "string") continue;
    const filter = query.queryKey[6] as FilterNode | undefined;
    const referenced = [datePropertyId, ...filterPropertyIds(filter)];
    if (!dependsOnChange(referenced, changedPropertyIds, base, options)) continue;
    if (!query.isActive()) {
      cache.remove(query);
      continue;
    }
    // An initial read has no cached data and can still return a pre-write row.
    if (query.state.fetchStatus !== "idle") void query.cancel({ revert: true });
    query.invalidate();
    needsRefresh = true;
  }
  return needsRefresh;
}

export function rowsOrderDependsOn(
  pageId: string,
  changedPropertyIds: readonly string[] | "any",
  base: IBase | undefined,
  options?: ChangeOptions,
): boolean {
  let dependsOn = false;
  for (const query of queryClient.getQueryCache().findAll({
    queryKey: ["base-rows", pageId],
    predicate: (query) => query.queryKey[2] !== "calendar",
  })) {
    const filter = query.queryKey[2] as FilterNode | undefined;
    const sorts = query.queryKey[3] as ViewSortConfig[] | undefined;
    const referenced = [
      ...filterPropertyIds(filter),
      ...(sorts ?? []).map((sort) => sort.propertyId),
    ];
    if (!dependsOnChange(referenced, changedPropertyIds, base, options)) continue;
    if (query.getObserversCount() > 0) {
      dependsOn = true;
    } else {
      queryClient.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
        refetchType: "none",
      });
    }
  }
  return dependsOn;
}

export function baseRowsQueryKey(
  pageId: string | undefined,
  filter: FilterNode | undefined,
  sorts: ViewSortConfig[] | undefined,
  viewer: ViewerDateContext,
) {
  const activeFilter = normalizeFilter(filter);
  return [
    "base-rows",
    pageId,
    activeFilter,
    sorts?.length ? sorts : undefined,
    rowsDateKey(activeFilter, viewer),
  ] as const;
}


export function findRowInInfinite(
  data: InfiniteData<IBaseRowsPage> | undefined,
  rowId: string,
): IBaseRow | undefined {
  if (!data) return undefined;
  for (const page of data.pages) {
    const row = page.items.find((r) => r.id === rowId);
    if (row) return row;
  }
  return undefined;
}

export function useBaseRowsQuery(
  pageId: string | undefined,
  filter?: FilterNode,
  sorts?: ViewSortConfig[],
) {
  const activeFilter = normalizeFilter(filter);
  const activeSorts = sorts?.length ? sorts : undefined;
  const viewer = useViewerDateContext();
  const { t } = useTranslation();
  const queryKey = baseRowsQueryKey(pageId, filter, sorts, viewer);

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) =>
      listRows(pageId!, {
        cursor: pageParam,
        limit: 100,
        filter: activeFilter,
        sorts: activeSorts,
        ...viewer,
      }),
    placeholderData: (previous, previousQuery) =>
      previousQuery &&
      hashKey(previousQuery.queryKey.slice(0, 4)) ===
        hashKey(queryKey.slice(0, 4))
        ? previous
        : undefined,
    enabled: !!pageId,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: IBaseRowsPage) =>
      lastPage.meta?.nextCursor ?? undefined,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const error = query.error;
    if (
      !pageId ||
      !query.data ||
      !isAxiosError(error) ||
      error.response?.status !== 400 ||
      error.response?.data?.code !== "BASE_CURSOR_STALE"
    ) {
      return;
    }

    // Oversized sort cursors refer to a row. If it changed or disappeared,
    // restart this list after any active edit has finished, keeping its draft.
    const store = getDefaultStore();
    const editing = editingCellAtomFamily(pageId);
    const recover = () => {
      const current = queryClient.getQueryState(queryKey);
      if (current?.error !== error || current.fetchStatus !== "idle") return;
      if (
        store.get(editing) ||
        queryClient.isMutating({
          mutationKey: BASE_ROW_MUTATION_KEY,
          predicate: (mutation) =>
            (mutation.state.variables as { pageId?: string } | undefined)
              ?.pageId === pageId,
        })
      ) {
        return;
      }
      void queryClient.resetQueries({ queryKey, exact: true });
    };
    const unsubscribeEdit = store.sub(editing, recover);
    const unsubscribeMutation = queryClient.getMutationCache().subscribe(recover);
    recover();
    return () => {
      unsubscribeEdit();
      unsubscribeMutation();
    };
  }, [pageId, query.data, query.error, queryKey]);

  const refPages = useMemo(
    () =>
      (query.data?.pages ?? [])
        .map((p) => p.references)
        .filter(Boolean) as RowReferences[],
    [query.data],
  );
  useHydrateReferences(pageId, refPages);

  const usesDates = queryKey[4] !== undefined;
  const serverZone = query.data?.pages[0]?.meta?.timeZone;
  const showingPlaceholder = query.isPlaceholderData;
  useEffect(() => {
    if (!pageId || showingPlaceholder || !usesDates) return;
    notifyRowsZone(pageId, serverZone, viewer.timeZone, t);
  }, [showingPlaceholder, usesDates, serverZone, viewer.timeZone, pageId, t]);

  return query;
}

export function flattenRows(
  data: InfiniteData<IBaseRowsPage> | undefined,
): IBaseRow[] {
  if (!data) return [];
  return data.pages.flatMap((page) => page.items);
}

export function useCreateRowMutation() {
  const { t } = useTranslation();
  return useMutation<IBaseRow, Error, CreateRowInput>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: (data) => createRow({ ...data, requestId: newRequestId() }),
    onSuccess: async (newRow) => {
      await cancelLoadedBaseRows(newRow.pageId);
      queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
        {
          queryKey: ["base-rows", newRow.pageId],
          predicate: (query) => query.queryKey[2] !== "calendar",
        },
        (old) => {
          if (!old) return old;
          const lastPageIndex = old.pages.length - 1;
          return {
            ...old,
            pages: old.pages.map((page, index) => {
              if (index === lastPageIndex) {
                return { ...page, items: [...page.items, newRow] };
              }
              return page;
            }),
          };
        },
      );
      const base = queryClient.getQueryData<IBase>(["bases", newRow.pageId]);
      const refreshCalendar = invalidateAffectedCalendarWindows(queryClient, newRow.pageId, "any");
      if (rowsOrderDependsOn(newRow.pageId, "any", base)) {
        scheduleRowsRefresh(newRow.pageId, "all");
      } else if (refreshCalendar) {
        scheduleRowsRefresh(newRow.pageId, "calendar");
      }
      if ((base?.views ?? []).some((v) => v.type === "kanban")) {
        queryClient.invalidateQueries({
          queryKey: ["base-rows", newRow.pageId],
          refetchType: "none",
        });
      }
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to create row")),
        color: "red",
      });
    },
  });
}

/** Single row by id — for deep links (?row=) pointing outside the loaded
 *  pages or the active view's filter. No retry: an error means the row is
 *  gone and the caller should close. */
export function useBaseRowQuery(
  pageId: string | undefined,
  rowId: string | undefined,
  options?: { enabled?: boolean; placeholderData?: IBaseRow },
) {
  return useQuery<IBaseRow, Error>({
    queryKey: ["base-row", pageId, rowId],
    queryFn: () => getRowInfo(rowId!, pageId!),
    enabled: !!pageId && !!rowId && (options?.enabled ?? true),
    placeholderData: options?.placeholderData,
    retry: false,
  });
}

type RowEditTarget = Pick<UpdateRowInput, "pageId" | "rowId" | "cells" | "position">;

// Applies a row edit to the caches before the reply and captures what rollback needs.
async function applyOptimisticRowUpdate(
  variables: RowEditTarget,
): Promise<RowUpdateContext> {
  const { seq, supersedes } = beginRowUpdate(variables.rowId);

  await cancelLoadedBaseRows(variables.pageId);

  const previousRows = queryClient
    .getQueriesData<InfiniteData<IBaseRowsPage>>({
      queryKey: ["base-rows", variables.pageId],
    })
    .flatMap(([key, data]): [QueryKey, IBaseRow][] => {
      const row = findRowInInfinite(data, variables.rowId);
      return row ? [[key, row]] : [];
    });

  queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
    { queryKey: ["base-rows", variables.pageId] },
    (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          items: page.items.map((row) =>
            row.id === variables.rowId
              ? {
                  ...row,
                  cells: { ...row.cells, ...variables.cells },
                  ...(variables.position !== undefined && {
                    position: variables.position,
                  }),
                }
              : row,
          ),
        })),
      };
    },
  );

  queryClient.setQueryData<IBaseRow>(
    ["base-row", variables.pageId, variables.rowId],
    (old) =>
      old ? { ...old, cells: { ...old.cells, ...variables.cells } } : old,
  );

  return { previousRows, seq, supersedes };
}

function rollbackRowUpdate(
  error: Error,
  variables: RowEditTarget,
  context: RowUpdateContext | undefined,
  fallbackMessage: string,
) {
  const chain = getRowUpdateChain(variables.rowId);
  const isLatest = !chain || chain.seq === context?.seq;
  if (isLatest) {
    for (const [key, previous] of context?.previousRows ?? []) {
      queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(key, (old) =>
        mapCachedRow(old, variables.rowId, (row) =>
          revertRowUpdate(row, previous, variables as UpdateRowInput),
        ),
      );
    }
  }
  if (chain && (!isLatest || context?.supersedes)) {
    chain.reconcile = true;
  }
  if (!chain?.reconcile) {
    queryClient.invalidateQueries({
      queryKey: ["base-row", variables.pageId, variables.rowId],
    });
    invalidateCalendarRows(variables.pageId);
  }
  notifications.show({
    message: getApiErrorMessage(error, fallbackMessage),
    color: "red",
  });
}

// Records the changed properties on the row's chain; false when a newer edit owns the chain.
function noteRowUpdateChanges(
  rowId: string,
  propertyIds: Iterable<string>,
  context: RowUpdateContext | undefined,
): boolean {
  const chain = getRowUpdateChain(rowId);
  if (!chain) return true;
  chain.changedPropertyIds ??= new Set();
  for (const id of propertyIds) chain.changedPropertyIds.add(id);
  return chain.seq === context?.seq;
}

function settleRowUpdate(
  variables: Pick<RowEditTarget, "pageId" | "rowId">,
  context: RowUpdateContext | undefined,
) {
  const chain = getRowUpdateChain(variables.rowId);
  if (!chain || chain.seq !== context?.seq) return;
  endRowUpdateChain(variables.rowId);
  if (chain.reconcile) reconcileRow(variables.pageId, variables.rowId);
  if (!chain.changedPropertyIds) return;
  const { pageId } = variables;
  const base = queryClient.getQueryData<IBase>(["bases", pageId]);
  const changed = [...chain.changedPropertyIds];
  const refreshCalendar = invalidateAffectedCalendarWindows(queryClient, pageId, changed, base);
  const regrouped = base?.views?.some((view) =>
    view.type === "kanban" && changed.includes(view.config?.groupByPropertyId),
  );
  if (regrouped) {
    invalidateBaseRows(pageId);
  } else if (rowsOrderDependsOn(pageId, changed, base)) {
    scheduleRowsRefresh(pageId, "all");
  } else if (refreshCalendar) {
    scheduleRowsRefresh(pageId, "calendar");
  }
}

export function patchRowsCells(
  client: QueryClient,
  pageId: string,
  rows: { id: string; cells: Record<string, unknown> }[],
  stamp: Partial<Pick<IBaseRow, "updatedAt" | "lastUpdatedById">>,
  { mutationSeq, patchLists = true }: { mutationSeq?: number; patchLists?: boolean } = {},
): void {
  const cellsById = new Map<string, Record<string, unknown>>();
  for (const { id, cells } of rows) {
    invalidateRowReconcile(id);
    const chain = getRowUpdateChain(id);
    if (chain && chain.seq !== mutationSeq) {
      // Keep the optimistic cells until this row's own request settles.
      chain.reconcile = true;
      noteRowUpdateChanges(id, Object.keys(cells), undefined);
    } else {
      cellsById.set(id, cells);
    }
  }
  if (!cellsById.size) return;

  const refreshDetails = new Set<string>();
  let refreshLists = false;
  const patch = (row: IBaseRow): IBaseRow => {
    const cells = cellsById.get(row.id);
    if (!cells) return row;
    // Two writes can share the same millisecond.
    if (stamp.updatedAt && row.updatedAt >= stamp.updatedAt) {
      refreshDetails.add(row.id);
      refreshLists = true;
      return row;
    }
    return { ...row, ...stamp, cells: { ...row.cells, ...cells } };
  };
  if (patchLists) {
    const queryKey = ["base-rows", pageId];
    for (const query of client.getQueryCache().findAll({ queryKey, fetchStatus: "fetching" })) {
      const data = query.state.data as InfiniteData<IBaseRowsPage> | undefined;
      if (
        query.state.fetchMeta?.fetchMore ||
        !data?.pages.some((page) => page.items.some((row) => cellsById.has(row.id)))
      ) {
        continue;
      }
      // A full refresh started before this patch can return the old cells.
      void query.cancel({ revert: true });
      scheduleRowsRefresh(pageId, query.queryKey[2] === "calendar" ? "calendar" : "all");
    }
    client.setQueriesData<InfiniteData<IBaseRowsPage>>(
      { queryKey },
      (old) =>
        old && {
          ...old,
          pages: old.pages.map((page) => ({ ...page, items: page.items.map(patch) })),
        },
    );
  }
  for (const id of cellsById.keys()) {
    const key = ["base-row", pageId, id];
    const detail = client.getQueryState<IBaseRow>(key);
    if (!detail?.data) continue;
    if (detail.fetchStatus === "fetching") refreshDetails.add(id);
    client.setQueryData(key, patch(detail.data));
  }
  if (refreshLists) {
    // A newer delta may cover different cells. Read the missing changes together.
    scheduleRowsRefresh(pageId, "all");
  }
  if (refreshDetails.size) {
    void client.invalidateQueries({
      queryKey: ["base-row", pageId],
      predicate: (query) => refreshDetails.has(query.queryKey[2] as string),
    });
  }
}

export function useUpdateRowMutation() {
  const { t } = useTranslation();
  return useMutation<IBaseRow, Error, UpdateRowInput, RowUpdateContext>({
    mutationKey: ROW_UPDATE_MUTATION_KEY,
    mutationFn: (data) =>
      enqueueRowUpdate(data.rowId, () =>
        updateRow({ ...data, requestId: newRequestId() }),
      ),
    onMutate: applyOptimisticRowUpdate,
    onError: (error, variables, context) =>
      rollbackRowUpdate(error, variables, context, t("Failed to update row")),
    onSuccess: (updatedRow, variables, context) => {
      if (!noteRowUpdateChanges(variables.rowId, Object.keys(variables.cells ?? {}), context)) {
        return;
      }

      queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
        { queryKey: ["base-rows", updatedRow.pageId] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((row) =>
                row.id === updatedRow.id
                  ? { ...row, ...updatedRow, cells: { ...row.cells, ...updatedRow.cells } }
                  : row,
              ),
            })),
          };
        },
      );
      queryClient.setQueryData<IBaseRow>(
        ["base-row", updatedRow.pageId, updatedRow.id],
        (old) =>
          old
            ? { ...old, ...updatedRow, cells: { ...old.cells, ...updatedRow.cells } }
            : old,
      );
    },
    onSettled: (_data, _error, variables, context) =>
      settleRowUpdate(variables, context),
  });
}

function currentUserId(): string | null {
  return getDefaultStore().get(currentUserAtom)?.user.id ?? null;
}

export function useRescheduleRowMutation() {
  const { t } = useTranslation();
  return useMutation<RescheduleRowResult, Error, RescheduleRowInput, RowUpdateContext>({
    mutationKey: ROW_UPDATE_MUTATION_KEY,
    mutationFn: (data) =>
      enqueueRowUpdate(data.rowId, () =>
        rescheduleRow({ ...data, requestId: newRequestId() }),
      ),
    onMutate: applyOptimisticRowUpdate,
    onError: (error, variables, context) =>
      rollbackRowUpdate(error, variables, context, t("Failed to update row")),
    onSuccess: (result, variables, context) => {
      noteRowUpdateChanges(
        variables.rowId,
        result.rows.flatMap((row) => Object.keys(row.cells)),
        context,
      );
      patchRowsCells(
        queryClient,
        variables.pageId,
        result.rows.map(({ rowId, cells }) => ({ id: rowId, cells })),
        { updatedAt: result.updatedAt, lastUpdatedById: currentUserId() },
        { mutationSeq: context?.seq },
      );
    },
    onSettled: (_data, _error, variables, context) =>
      settleRowUpdate(variables, context),
  });
}

export function useUndoRescheduleMutation() {
  const { t } = useTranslation();
  return useMutation<UndoRescheduleResult, Error, UndoRescheduleInput>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: (data) =>
      undoReschedule({ ...data, requestId: newRequestId() }),
    onSuccess: (result, variables) => {
      patchRowsCells(
        queryClient,
        variables.pageId,
        result.rows.map(({ rowId, cells }) => ({ id: rowId, cells })),
        { updatedAt: result.updatedAt, lastUpdatedById: currentUserId() },
      );
      const base = queryClient.getQueryData<IBase>(["bases", variables.pageId]);
      const changed = result.rows.flatMap((row) => Object.keys(row.cells));
      const refreshCalendar = invalidateAffectedCalendarWindows(
        queryClient, variables.pageId, changed, base,
      );
      if (rowsOrderDependsOn(variables.pageId, changed, base)) {
        scheduleRowsRefresh(variables.pageId, "all");
      } else if (refreshCalendar) {
        scheduleRowsRefresh(variables.pageId, "calendar");
      }
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to update row")),
        color: "red",
      });
    },
  });
}

export function useDeleteRowMutation() {
  const { t } = useTranslation();
  return useMutation<void, Error, DeleteRowInput, RowCacheContext>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: (data) => deleteRow({ ...data, requestId: newRequestId() }),
    onMutate: async (variables) => {
      await cancelLoadedBaseRows(variables.pageId);

      const snapshots = queryClient.getQueriesData<
        InfiniteData<IBaseRowsPage>
      >({ queryKey: ["base-rows", variables.pageId] });

      queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
        { queryKey: ["base-rows", variables.pageId] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.filter((row) => row.id !== variables.rowId),
            })),
          };
        },
      );

      return { snapshots };
    },
    onError: (error, variables, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to delete row")),
        color: "red",
      });
    },
  });
}

export function useDeleteRowsMutation() {
  const { t } = useTranslation();
  return useMutation<void, Error, DeleteRowsInput, RowCacheContext>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: (data) => deleteRows({ ...data, requestId: newRequestId() }),
    onMutate: async (variables) => {
      await cancelLoadedBaseRows(variables.pageId);

      const snapshots = queryClient.getQueriesData<
        InfiniteData<IBaseRowsPage>
      >({ queryKey: ["base-rows", variables.pageId] });

      const removeSet = new Set(variables.rowIds);
      queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
        { queryKey: ["base-rows", variables.pageId] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.filter((row) => !removeSet.has(row.id)),
            })),
          };
        },
      );

      return { snapshots };
    },
    onError: (error, __, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to delete rows")),
        color: "red",
      });
    },
  });
}




export function useReorderRowMutation() {
  const { t } = useTranslation();
  return useMutation<void, Error, ReorderRowInput, RowCacheContext>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: (data) => reorderRow({ ...data, requestId: newRequestId() }),
    onMutate: async (variables) => {
      await cancelLoadedBaseRows(variables.pageId);

      const snapshots = queryClient.getQueriesData<
        InfiniteData<IBaseRowsPage>
      >({ queryKey: ["base-rows", variables.pageId] });

      queryClient.setQueriesData<InfiniteData<IBaseRowsPage>>(
        { queryKey: ["base-rows", variables.pageId] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((row) =>
                row.id === variables.rowId
                  ? { ...row, position: variables.position }
                  : row,
              ),
            })),
          };
        },
      );

      return { snapshots };
    },
    onError: (error, variables, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to reorder row")),
        color: "red",
      });
    },
  });
}

type KanbanMoveCardInput = {
  pageId: string;
  rowId: string;
  sourceColumnFilter: FilterNode | undefined;
  destColumnFilter: FilterNode | undefined;
  columnChanged: boolean;
  groupByPropertyId: string;
  destChoiceValue: string | null;
  position: string;
};

type KanbanMoveCardContext = {
  snapshots: [readonly unknown[], unknown][];
};

function refreshCalendarAfterCardWrite({ pageId }: IBaseRow) {
  // Card position breaks ties between events with the same date in a capped window.
  if (invalidateAffectedCalendarWindows(queryClient, pageId, "any")) {
    scheduleRowsRefresh(pageId, "calendar");
  }
}

export function useKanbanMoveCardMutation() {
  const { t } = useTranslation();
  const viewer = useViewerDateContext();
  return useMutation<IBaseRow, Error, KanbanMoveCardInput, KanbanMoveCardContext>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: ({ pageId, rowId, columnChanged, groupByPropertyId, destChoiceValue, position }) =>
      updateRow({
        pageId,
        rowId,
        cells: columnChanged ? { [groupByPropertyId]: destChoiceValue } : {},
        position,
        requestId: newRequestId(),
      }),
    onMutate: async (variables) => {
      const { pageId, rowId, sourceColumnFilter, destColumnFilter, columnChanged, groupByPropertyId, destChoiceValue, position } = variables;

      await cancelLoadedBaseRows(pageId);

      const sourceKey = baseRowsQueryKey(pageId, sourceColumnFilter, undefined, viewer);
      const destKey = baseRowsQueryKey(pageId, destColumnFilter, undefined, viewer);

      const sourceSnapshot = queryClient.getQueryData<InfiniteData<IBaseRowsPage>>(sourceKey);
      const destSnapshot = queryClient.getQueryData<InfiniteData<IBaseRowsPage>>(destKey);
      const snapshots: KanbanMoveCardContext["snapshots"] = [
        [sourceKey, sourceSnapshot],
        [destKey, destSnapshot],
      ];

      if (columnChanged) {
        queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(sourceKey, (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.filter((r) => r.id !== rowId),
            })),
          };
        });

        const movingRow = findRowInInfinite(sourceSnapshot, rowId);
        if (movingRow) {
          const moved: IBaseRow = {
            ...movingRow,
            cells: { ...movingRow.cells, [groupByPropertyId]: destChoiceValue },
            position,
          };
          queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(destKey, (old) => {
            if (!old) return old;
            const lastPageIndex = old.pages.length - 1;
            return {
              ...old,
              pages: old.pages.map((page, index) =>
                index === lastPageIndex
                  ? { ...page, items: [...page.items, moved] }
                  : page,
              ),
            };
          });
        }

      } else {
        queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(destKey, (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((r) =>
                r.id === rowId ? { ...r, position } : r,
              ),
            })),
          };
        });
      }

      return { snapshots };
    },
    onSuccess: refreshCalendarAfterCardWrite,
    onError: (error, __, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to move card")),
        color: "red",
      });
    },
  });
}

type KanbanCreateCardInput = {
  pageId: string;
  destColumnFilter: FilterNode | undefined;
  groupByPropertyId: string;
  columnKey: string;
  position?: string;
};

export function useKanbanCreateCardMutation() {
  const { t } = useTranslation();
  const viewer = useViewerDateContext();
  return useMutation<IBaseRow, Error, KanbanCreateCardInput>({
    mutationKey: BASE_ROW_MUTATION_KEY,
    mutationFn: ({ pageId, groupByPropertyId, columnKey, position }) =>
      createRow({
        pageId,
        cells: columnKey === NO_VALUE_CHOICE_ID ? {} : { [groupByPropertyId]: columnKey },
        position,
        requestId: newRequestId(),
      }),
    onSuccess: async (newRow, variables) => {
      const { pageId, destColumnFilter } = variables;
      await cancelLoadedBaseRows(pageId);
      const destKey = baseRowsQueryKey(pageId, destColumnFilter, undefined, viewer);
      queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(destKey, (old) => {
        if (!old) return old;
        const lastPageIndex = old.pages.length - 1;
        return {
          ...old,
          pages: old.pages.map((page, index) =>
            index === lastPageIndex
              ? { ...page, items: [...page.items, newRow] }
              : page,
          ),
        };
      });
      queryClient.setQueryData<IBaseRow>(
        ["base-row", newRow.pageId, newRow.id],
        newRow,
      );
      refreshCalendarAfterCardWrite(newRow);
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to add card")),
        color: "red",
      });
    },
  });
}

function removeInactiveCalendarRows(pageId: string) {
  queryClient.removeQueries({
    queryKey: ["base-rows", pageId, "calendar"],
    type: "inactive",
  });
}

export function invalidateBaseRows(pageId: string) {
  removeInactiveCalendarRows(pageId);
  queryClient.invalidateQueries({ queryKey: ["base-rows", pageId] });
}

export function invalidateCalendarRows(pageId: string) {
  removeInactiveCalendarRows(pageId);
  queryClient.invalidateQueries({
    queryKey: ["base-rows", pageId, "calendar"],
  });
}
