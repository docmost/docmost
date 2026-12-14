import type { QueryClient } from "@tanstack/react-query";
import api from "@/lib/api-client";
import type {
  PagePropertyList,
  SystemPagePropertyType,
} from "./page-property.types";

export async function getPageProperties(
  pageId: string,
  propertyIds?: string[],
  signal?: AbortSignal,
) {
  const response = await api.post<PagePropertyList>(
    "/pages/properties",
    { pageId, propertyIds },
    { signal },
  );
  return response.data;
}

// Coalesce edits received while a value read is in flight into one trailing read.
const pending = new WeakMap<PagePropertyList, Set<string>>();

export function refreshChangedProperties(
  client: QueryClient,
  pageId: string,
  propertyIds?: string[],
) {
  const panels = client.getQueryCache().findAll({
    queryKey: ["page-properties"],
    predicate: ({ queryKey }) => queryKey[2] === pageId,
  });
  for (const panel of panels) {
    const { queryKey, state } = panel;
    const current = state.data as PagePropertyList | undefined;
    if (!current) {
      // Invalidation alone can reuse an initial request started before the event.
      void client.resetQueries({ queryKey });
    } else if (
      client.isMutating({
        mutationKey: ["change-page-properties", queryKey[1], pageId],
      })
    ) {
      // The pending save will fetch the latest state after it settles.
      void client.invalidateQueries({ queryKey, refetchType: "none" });
    } else if (
      panel.isActive() &&
      propertyIds?.length &&
      state.fetchStatus === "idle" &&
      !state.isInvalidated
    ) {
      const queued = pending.get(current);
      if (queued) {
        for (const id of propertyIds) queued.add(id);
        continue;
      }
      const next = new Set<string>();
      pending.set(current, next);
      void refreshValues(
        client,
        pageId,
        queryKey,
        current,
        propertyIds,
      ).finally(() => {
        pending.delete(current);
        if (next.size) refreshChangedProperties(client, pageId, [...next]);
      });
    } else {
      void client.invalidateQueries({ queryKey });
    }
  }
}

export async function refreshValues(
  client: QueryClient,
  pageId: string,
  queryKey: readonly unknown[],
  current: PagePropertyList,
  ids: string[],
  signal?: AbortSignal,
) {
  const initial = client.getQueryState(queryKey);
  try {
    const result = await getPageProperties(pageId, ids, signal);
    const state = client.getQueryState(queryKey);
    if (signal?.aborted || !state?.data) return;
    if (state !== initial || state.data !== current) {
      // A concurrent refresh or write supersedes polling. A live edit must be replayed.
      if (!signal) void client.invalidateQueries({ queryKey });
      return;
    }
    if (current.permissions.canEdit !== result.permissions.canEdit) {
      void client.resetQueries({ queryKey });
      return;
    }
    const values = new Map(result.properties.map((field) => [field.id, field]));
    let matched = 0;
    const properties = current.properties.map((field) => {
      const fresh = values.get(field.id);
      if (!fresh || fresh.schemaVersion !== field.schemaVersion) return field;
      matched++;
      return fresh;
    });
    if (
      matched !== ids.length ||
      values.size !== ids.length ||
      !ids.every((id) => values.has(id))
    ) {
      // A field was created, changed type, reordered or removed during the read.
      void client.invalidateQueries({ queryKey });
      return;
    }
    client.setQueryData(queryKey, { ...current, properties });
  } catch {
    if (!signal?.aborted && client.getQueryData(queryKey) === current)
      void client.resetQueries({ queryKey });
  }
}

export function refreshSystemPageProperties(
  client: QueryClient,
  source: SystemPagePropertyType,
  pageId?: string,
) {
  return client.invalidateQueries({
    queryKey: ["page-properties"],
    predicate: ({ queryKey, state }) =>
      (!pageId || queryKey[2] === pageId) &&
      (state.data === undefined ||
        (state.data as PagePropertyList).properties.some(
          (field) => field.type === source,
        )),
  });
}
