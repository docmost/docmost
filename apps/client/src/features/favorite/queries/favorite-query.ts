import { useMemo } from "react";
import {
  infiniteQueryOptions,
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  addFavorite,
  removeFavorite,
  getFavorites,
  getFavoriteIds,
  ToggleFavoriteParams,
} from "../services/favorite-service";
import { FavoriteType } from "../types/favorite.types";
import { queryClient as appQueryClient } from "@/main.tsx";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";

const favoritesQuery = (type?: FavoriteType, spaceId?: string) =>
  infiniteQueryOptions({
    queryKey: ["favorites", type, spaceId],
    queryFn: ({ pageParam }) =>
      getFavorites({ type, spaceId, cursor: pageParam, limit: 15 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    refetchOnMount: true,
  });

export function useFavoritesQuery(type?: FavoriteType, spaceId?: string) {
  return useInfiniteQuery(favoritesQuery(type, spaceId));
}

export function prefetchFavorites(type?: FavoriteType, spaceId?: string) {
  void appQueryClient.prefetchInfiniteQuery(favoritesQuery(type, spaceId));
}

export function useFavoriteIds(type: FavoriteType, spaceId?: string): Set<string> {
  const { data } = useQuery({
    queryKey: ["favorite-ids", type, spaceId],
    queryFn: () => getFavoriteIds(type, spaceId),
    refetchOnMount: true,
  });

  const items = data?.items;
  return useMemo(() => new Set(items ?? []), [items]);
}

function getEntityId(variables: ToggleFavoriteParams): string | undefined {
  if (variables.type === "page") return variables.pageId;
  if (variables.type === "space") return variables.spaceId;
  if (variables.type === "template") return variables.templateId;
  return undefined;
}

// name: the item's name for the notification, when the caller has one.
export function useAddFavoriteMutation(name?: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, ToggleFavoriteParams>({
    mutationFn: (data) => addFavorite(data),
    onSuccess: (_result, variables) => {
      const entityId = getEntityId(variables);
      if (entityId) {
        queryClient.setQueriesData<{ items: string[]; meta: any }>(
          { queryKey: ["favorite-ids", variables.type] },
          (old) => {
            if (!old) return old;
            if (old.items.includes(entityId)) return old;
            return { ...old, items: [...old.items, entityId] };
          },
        );
      }
      queryClient.invalidateQueries({
        queryKey: ["favorites", variables.type],
      });
      notifications.show({
        message: name
          ? t("Added {{name}} to favorites", { name })
          : t("Added to favorites"),
      });
    },
  });
}

// name: the item's name for the notification, when the caller has one.
export function useRemoveFavoriteMutation(name?: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, ToggleFavoriteParams>({
    mutationFn: (data) => removeFavorite(data),
    onSuccess: (_result, variables) => {
      const entityId = getEntityId(variables);
      if (entityId) {
        queryClient.setQueriesData<{ items: string[]; meta: any }>(
          { queryKey: ["favorite-ids", variables.type] },
          (old) => {
            if (!old) return old;
            return { ...old, items: old.items.filter((id) => id !== entityId) };
          },
        );
      }
      queryClient.invalidateQueries({
        queryKey: ["favorites", variables.type],
      });
      notifications.show({
        message: name
          ? t("Removed {{name}} from favorites", { name })
          : t("Removed from favorites"),
      });
    },
  });
}
