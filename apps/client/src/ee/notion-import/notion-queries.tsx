import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAtomValue } from "jotai";
import { isAxiosError } from "axios";
import Paginate from "@/components/common/paginate";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { getApiErrorMessage } from "@/lib/api-error";
import { getTeamspaces, searchRoots } from "./notion-import.service";
import type { Page, PageFilters, RunActions, RunInfo } from "./notion-import.types";
import { working } from "./notion-plan";

export const useMigrationKey = () => ["notion-migrations", useAtomValue(workspaceAtom)?.id];

export const planPageSize = 10;

// The editable plan is already local. Search the entire selection before slicing the visible page.
export function usePlanItems<T>(items: T[], label: (item: T) => string) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const term = search.trim().toLowerCase();
  const matches = term ? items.filter((item) => label(item).toLowerCase().includes(term)) : items;
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / planPageSize) - 1));
  const offset = current * planPageSize;
  return {
    items: matches.slice(offset, offset + planPageSize),
    search,
    searchable: items.length > planPageSize || Boolean(search),
    onSearch: (value: string) => { setSearch(value); setPage(0); },
    pagination: (
      <Paginate hasPrevPage={current > 0} hasNextPage={offset + planPageSize < matches.length}
        onPrev={() => setPage(current - 1)} onNext={() => setPage(current + 1)} />
    ),
  };
}

export function useTeamspacePreview(run: RunInfo, enabled: boolean) {
  const refresh = useRef(false);
  const query = useQuery({
    queryKey: ["notion-teamspaces", useAtomValue(workspaceAtom)?.id, run.id, run.updatedAt],
    enabled,
    queryFn: ({ signal }) => {
      const restart = refresh.current;
      refresh.current = false;
      return getTeamspaces(run.id, restart, signal);
    },
    refetchInterval: ({ state }) =>
      !state.error && ["searching", "reporting"].includes(state.data?.status) ? 2000 : false,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  return {
    ...query,
    refresh: () => {
      refresh.current = true;
      return query.refetch();
    },
  };
}

export function useRootList(run: RunInfo, term: string, enabled: boolean) {
  const client = useQueryClient();
  // These results come from Notion, so invalidating local reports on discovery
  // must not replay every search page. Reconnecting updates the run timestamp.
  const queryKey = ["notion-roots", useAtomValue(workspaceAtom)?.id, run.id, run.updatedAt, term];
  const { data, isFetching, isError, error, hasNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey,
    enabled,
    queryFn: ({ pageParam, signal }) => searchRoots(run.id, term, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page, _pages, _cursor, cursors) =>
      page.nextCursor && !cursors.includes(page.nextCursor) ? page.nextCursor : undefined,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const pages = data?.pages ?? [];
  const last = pages[pages.length - 1];
  const items = new Map(pages.flatMap((page) => page.items.map((item) => [item.id, item] as const)));

  // A Notion search batch can consist entirely of nested content. Keep going
  // until there's something to show or the source runs out of results.
  const skipEmpty = hasNextPage && !last?.items.length && !isError;
  useEffect(() => {
    if (enabled && skipEmpty && !isFetching) void fetchNextPage();
  }, [enabled, skipEmpty, isFetching, fetchNextPage, last]);

  return {
    items: [...items.values()],
    loading: isFetching || skipEmpty,
    error,
    incomplete: Boolean(last?.nextCursor && !hasNextPage),
    hasNextPage,
    fetchNextPage,
    refresh: () => client.resetQueries({ queryKey, exact: true }),
  };
}

export function useRunActions(): RunActions & { error: string } {
  const key = useMigrationKey();
  const client = useQueryClient();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function execute<T>(operation: () => Promise<T>): Promise<T | undefined> {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      await client.invalidateQueries({ queryKey: key });
      return result;
    } catch (err) {
      setError(getApiErrorMessage(err, t("The migration action failed. Check the connection and try again.")));
      if (isAxiosError(err) && err.response?.status === 409) {
        await client.invalidateQueries({ queryKey: key });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { execute, error, busy };
}

type PageReader<T> = (id: string, filters: PageFilters, signal?: AbortSignal) => Promise<Page<T>>;

export function useRunPage<T>(run: RunInfo, kind: string, read: PageReader<T>, filters: PageFilters = {}) {
  const key = useMigrationKey();
  const filterKey = JSON.stringify([run.id, run.generation, filters]);
  const [page, setPage] = useState({ filterKey, offset: 0 });
  const offset = page.filterKey === filterKey ? page.offset : 0;
  const limit = 25;
  const query = useQuery({
    queryKey: [...key, run.id, run.generation, kind, filters, offset],
    queryFn: ({ signal }) => read(run.id, { ...filters, offset, limit }, signal),
    gcTime: 0, retry: false, refetchInterval: working(run.status) ? 4000 : false,
  });
  const pagination = (
    <Paginate hasPrevPage={offset > 0} hasNextPage={Boolean(query.data?.hasMore)}
      onPrev={() => setPage({ filterKey, offset: Math.max(0, offset - limit) })}
      onNext={() => setPage({ filterKey, offset: offset + limit })} />
  );
  return { query, pagination };
}
