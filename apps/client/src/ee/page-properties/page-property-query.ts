import { useEffect } from "react";
import { isAxiosError } from "axios";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import api from "@/lib/api-client";
import {
  getPageProperties,
  refreshValues,
} from "./refresh-system-page-properties";
import { getApiErrorMessage } from "@/lib/api-error";
import type {
  PageProperty,
  PagePropertyChange,
  PagePropertyList,
} from "./page-property.types";

type PropertyMove = Pick<PageProperty, "id" | "position" | "schemaVersion">;

function byPosition(a: PageProperty, b: PageProperty) {
  if (a.position === b.position) return a.id.localeCompare(b.id, "en");
  return a.position < b.position ? -1 : 1;
}

function applyChange(properties: PageProperty[], change: PagePropertyChange) {
  if (change.action === "values/update") {
    return properties.map((property) => {
      const selected = change.pickedPerson;
      if (
        selected &&
        property.type === "person" &&
        property.id in change.expectedSchemaVersions
      ) {
        property = {
          ...property,
          people: [...(property.people ?? []), selected],
        };
      }
      if ("values" in change)
        return property.id in change.values
          ? { ...property, value: change.values[property.id] }
          : property;
      const updates = change.selectionChanges[property.id];
      if (!updates) return property;
      const ids = new Set(Array.isArray(property.value) ? property.value : []);
      for (const [id, selected] of Object.entries(updates)) {
        if (selected) ids.add(id);
        else ids.delete(id);
      }
      return { ...property, value: ids.size ? [...ids] : null };
    });
  }
  if (change.action === "reorder") {
    return properties
      .map((p) =>
        p.id === change.propertyId ? { ...p, position: change.position } : p,
      )
      .sort(byPosition);
  }
  return properties;
}

export function usePageProperties(pageId: string, userId: string) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const queryKey = ["page-properties", userId, pageId];
  const mutationKey = ["change-page-properties", userId, pageId];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getPageProperties(pageId, undefined, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  // Only these values can change without a page event. Discard a partial
  // response if the panel has been reset or refreshed in the meantime.
  const current = query.data;
  useEffect(() => {
    if (!current || query.isError) return;
    const ids = current.properties
      .filter(
        (field) =>
          field.type === "verificationStatus" ||
          field.type === "pageCreator" ||
          (field.type === "person" && !!field.value),
      )
      .map((field) => field.id);
    if (!ids.length) return;
    const controller = new AbortController();
    const key = ["page-properties", userId, pageId];
    const refresh = () => {
      if (document.hidden || client.isFetching({ queryKey: key })) return;
      void refreshValues(client, pageId, key, current, ids, controller.signal);
    };
    const timer = setInterval(refresh, 60_000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [client, current, pageId, query.isError, userId]);

  const mutation = useMutation({
    mutationKey,
    gcTime: 0,
    scope: { id: mutationKey.join("/") },
    onMutate: () => client.getQueryState(queryKey)?.dataUpdateCount,
    mutationFn: async ({ action, ...body }: PagePropertyChange) => {
      // Names and avatars are only for optimistic display.
      if ("pickedPerson" in body) delete body.pickedPerson;
      const response = await api.post<
        PageProperty | PageProperty[] | PropertyMove | void
      >(`/pages/properties/${action}`, { pageId, ...body });
      return response?.data;
    },
    onSuccess: (result, change, initialCount) => {
      void client.invalidateQueries({
        queryKey: ["page-verification-changes", pageId],
      });
      // A remote edit or an access check can race the write response.
      const state = client.getQueryState(queryKey);
      if (!state?.data) return;
      if (
        state.isInvalidated ||
        state.fetchStatus === "fetching" ||
        state.dataUpdateCount !== initialCount
      ) {
        void client.invalidateQueries({ queryKey });
        return;
      }
      client.setQueryData<PagePropertyList>(queryKey, (current) => {
        if (!current?.permissions.canEdit) return current;
        const merged = new Map(current.properties.map((p) => [p.id, p]));
        if (change.action === "delete") {
          merged.delete(change.propertyId);
        } else if (result) {
          for (const updated of Array.isArray(result) ? result : [result]) {
            const prior = merged.get(updated.id);
            if (prior && prior.schemaVersion <= updated.schemaVersion)
              merged.set(
                updated.id,
                "type" in updated ? updated : { ...prior, ...updated },
              );
            else if (!prior && change.action === "create" && "type" in updated)
              merged.set(updated.id, updated);
          }
        }
        return {
          ...current,
          properties: [...merged.values()].sort(byPosition),
        };
      });
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to update property")),
        color: "red",
      });
      if (
        isAxiosError(error) &&
        [401, 403, 404].includes(error.response?.status)
      )
        void client.resetQueries({ queryKey });
      else void client.invalidateQueries({ queryKey });
    },
  });
  const pending = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (item) => item.state.variables as PagePropertyChange,
  });

  // Keep rapid picks and moves visible in submission order until each save settles.
  const fields = query.data?.properties ?? [];
  const properties = query.data?.permissions.canEdit
    ? pending.reduce(applyChange, fields)
    : fields;
  return { query, properties, mutation };
}
