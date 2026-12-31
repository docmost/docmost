import {
  InfiniteData,
  infiniteQueryOptions,
  type Query,
  QueryKey,
  useInfiniteQuery,
  UseInfiniteQueryResult,
  useMutation,
  useQuery,
  UseQueryResult,
  keepPreviousData,
} from "@tanstack/react-query";
import {
  createPage,
  deletePage,
  getPageById,
  getSidebarPages,
  updatePage,
  movePage,
  getPageBreadcrumbs,
  getRecentChanges,
  getRecentlyViewedPages,
  getCreatedByPages,
  getAllSidebarPages,
  getDeletedPages,
  restorePage,
} from "@/features/page/services/page-service";
import {
  IPage,
  IPageInput,
  SidebarPagesParams,
} from "@/features/page/types/page.types";
import { notifications } from "@mantine/notifications";
import { IPagination, QueryParams } from "@/lib/types.ts";
import { retryNetworkError } from "@/lib/api-error";
import { queryClient } from "@/main.tsx";
import { buildTree, toSpaceTreeNode } from "@/features/page/tree/utils";
import { useEffect } from "react";
import { validate as isValidUuid } from "uuid";
import { useTranslation } from "react-i18next";
import { useAtom } from "jotai";
import { treeDataAtom } from "@/features/page/tree/atoms/tree-data-atom";
import { treeModel } from "@/features/page/tree/model/tree-model";
import { NOTIFICATION_KEY } from "@/features/notification/queries/notification-query";
import { useQueryEmit } from "@/features/websocket/use-query-emit";

export function usePageQuery(
  pageInput: Partial<IPageInput>,
  options?: { staleTime?: number; refetchOnMount?: boolean | "always" },
): UseQueryResult<IPage, Error> {
  const query = useQuery({
    queryKey: ["pages", pageInput.pageId],
    queryFn: () => getPageById(pageInput),
    enabled: !!pageInput.pageId,
    staleTime: 5 * 60 * 1000,
    retry: retryNetworkError,
    ...options,
  });

  useEffect(() => {
    const cached = queryClient.getQueryState<IPage>([
      "pages",
      pageInput.pageId,
    ]);
    if (!cached?.data) return;
    const mirrorKey = isValidUuid(pageInput.pageId)
      ? ["pages", cached.data.slugId]
      : ["pages", cached.data.id];
    const mirrored = queryClient.getQueryState(mirrorKey);
    if (mirrored?.data && mirrored.dataUpdatedAt >= cached.dataUpdatedAt) {
      return;
    }
    queryClient.setQueryData(mirrorKey, cached.data, {
      updatedAt: cached.dataUpdatedAt,
    });
  }, [query.data]);

  return query;
}

// Fills both keys the page route reads, so a hovered link opens from cache.
export async function prefetchPage(pageId: string) {
  await queryClient.prefetchQuery({
    queryKey: ["pages", pageId],
    queryFn: () => getPageById({ pageId }),
    staleTime: 5 * 60 * 1000,
  });
  const cached = queryClient.getQueryState<IPage>(["pages", pageId]);
  const slugId = cached?.data?.slugId;
  if (!slugId || slugId === pageId) return;
  const mirrored = queryClient.getQueryState(["pages", slugId]);
  if (mirrored?.data && mirrored.dataUpdatedAt >= cached.dataUpdatedAt) return;
  queryClient.setQueryData(["pages", slugId], cached.data, {
    updatedAt: cached.dataUpdatedAt,
  });
}

export function useCreatePageMutation() {
  const { t } = useTranslation();
  return useMutation<IPage, Error, Partial<IPageInput>>({
    mutationFn: (data) => createPage(data),
    onSuccess: (data) => {
      invalidateOnCreatePage(data);
    },
    onError: (error) => {
      notifications.show({ message: t("Failed to create page"), color: "red" });
    },
  });
}

export function updatePageData(data: IPage) {
  const pageBySlug = queryClient.getQueryData<IPage>(["pages", data.slugId]);
  const pageById = queryClient.getQueryData<IPage>(["pages", data.id]);

  if (pageBySlug) {
    queryClient.setQueryData(["pages", data.slugId], {
      ...pageBySlug,
      ...data,
    });
  }

  if (pageById) {
    queryClient.setQueryData(["pages", data.id], { ...pageById, ...data });
  }

  invalidateOnUpdatePage(
    data.spaceId,
    data.parentPageId,
    data.id,
    data.title,
    data.icon,
    data.updatedAt,
  );
}

export function useUpdateTitlePageMutation(pageId: string) {
  return useMutation<IPage, Error, Partial<IPageInput>>({
    mutationFn: (data) => updatePage(data),
    scope: { id: `page-title-${pageId}` },
  });
}

export function useUpdatePageMutation() {
  return useMutation<IPage, Error, Partial<IPageInput>>({
    mutationFn: (data) => updatePage(data),
    onSuccess: (data) => {
      updatePageData(data);
    },
  });
}

export function useRemovePageMutation(spaceId?: string) {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: (pageId: string) => deletePage(pageId, false),
    onSuccess: (_, pageId) => {
      notifications.show({ message: t("Page moved to trash") });

      // Stamp deletedAt so a re-visit shows the trash banner, not stale state.
      const cached = queryClient.getQueryData<IPage>(["pages", pageId]);
      if (cached) {
        const stamped = { ...cached, deletedAt: new Date() };
        queryClient.setQueryData(["pages", cached.id], stamped);
        queryClient.setQueryData(["pages", cached.slugId], stamped);
      }

      queryClient.invalidateQueries({ queryKey: ["space"] });
      queryClient.invalidateQueries({
        predicate: (item) =>
          ["trash-list"].includes(item.queryKey[0] as string),
      });
      return invalidateOnDeletePage(pageId, spaceId ?? cached?.spaceId);
    },
    onError: (error) => {
      notifications.show({ message: t("Failed to delete page"), color: "red" });
    },
  });
}

export function useDeletePageMutation(spaceId?: string) {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: (pageId: string) => deletePage(pageId, true),
    onSuccess: (_, pageId) => {
      notifications.show({ message: t("Page deleted successfully") });

      // Invalidate to refresh trash lists
      queryClient.invalidateQueries({
        predicate: (item) =>
          ["trash-list"].includes(item.queryKey[0] as string),
      });
      return invalidateOnDeletePage(pageId, spaceId);
    },
    onError: (error) => {
      const message =
        error["response"]?.data?.message || t("Failed to delete page");
      notifications.show({ message, color: "red" });
    },
  });
}

export function useMovePageMutation() {
  return useMutation({ mutationFn: movePage });
}

export function useRestorePageMutation() {
  const { t } = useTranslation();
  const [treeData, setTreeData] = useAtom(treeDataAtom);
  const emit = useQueryEmit();

  return useMutation({
    mutationFn: (pageId: string) => restorePage(pageId),
    onSuccess: async (restoredPage) => {
      notifications.show({ message: t("Page restored successfully") });

      // Check if the page already exists in the tree (it shouldn't)
      if (!treeModel.find(treeData, restoredPage.id)) {
        // Create the tree node data with hasChildren from backend
        const nodeData = toSpaceTreeNode(restoredPage);

        // Determine the parent and index
        const parentId = restoredPage.parentPageId || null;
        let index = 0;

        if (parentId) {
          const parentNode = treeModel.find(treeData, parentId);
          if (parentNode) {
            index = parentNode.children?.length || 0;
          }
        } else {
          // Root level page
          index = treeData.length;
        }

        // Add the node to the tree
        setTreeData(treeModel.insert(treeData, parentId, nodeData, index));

        // Emit websocket event to sync with other users
        setTimeout(() => {
          emit({
            operation: "addTreeNode",
            spaceId: restoredPage.spaceId,
            payload: {
              parentId,
              index,
              data: nodeData,
              restored: true,
            },
          });
        }, 50);
      }

      // Merge — restore endpoint returns a skinny page;
      // Replace would strip space/permissions/content and break the editor.
      const merge = (cached: IPage | undefined) =>
        cached ? { ...cached, ...restoredPage } : cached;
      queryClient.setQueryData<IPage>(["pages", restoredPage.id], merge);
      queryClient.setQueryData<IPage>(["pages", restoredPage.slugId], merge);

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["trash-list", restoredPage.spaceId],
        }),
        refreshPageTrashQueries(restoredPage.spaceId),
      ]);
    },
    onError: (error) => {
      notifications.show({ message: t("Failed to restore page"), color: "red" });
    },
  });
}

export function useGetSidebarPagesQuery(
  data: SidebarPagesParams | null,
  { loadAll = false } = {},
): UseInfiniteQueryResult<InfiniteData<IPagination<IPage>, unknown>> {
  const query = useInfiniteQuery({
    queryKey:
      data?.spaceId && !data.pageId
        ? ["root-sidebar-pages", data.spaceId]
        : ["sidebar-pages", data],
    enabled: !!data?.pageId || !!data?.spaceId,
    queryFn: ({ pageParam }) =>
      getSidebarPages({ ...data, cursor: pageParam, limit: 100 }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta?.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (loadAll && hasNextPage && !isFetching && !isError) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [loadAll, hasNextPage, isFetching, isError, fetchNextPage]);
  return query;
}

export function useGetRootSidebarPagesQuery(
  { spaceId }: SidebarPagesParams,
  enabled = true,
) {
  return useGetSidebarPagesQuery(enabled ? { spaceId } : null, {
    loadAll: enabled,
  });
}

export function usePageBreadcrumbsQuery(
  pageId: string,
): UseQueryResult<Partial<IPage[]>, Error> {
  return useQuery({
    queryKey: ["breadcrumbs", pageId],
    queryFn: () => getPageBreadcrumbs(pageId),
    enabled: !!pageId,
  });
}

export async function fetchAllAncestorChildren(params: SidebarPagesParams) {
  // not using a hook here, so we can call it inside a useEffect hook
  const response = await queryClient.fetchQuery({
    queryKey: ["sidebar-pages", params],
    queryFn: () => getAllSidebarPages(params),
    staleTime: 30 * 60 * 1000,
  });

  const allItems = response.pages.flatMap((page) => page.items);
  return buildTree(allItems);
}

export const RECENTLY_VIEWED_PAGES_KEY = ["recently-viewed-pages"];

export function useRecentlyViewedPagesQuery() {
  return useQuery({
    queryKey: RECENTLY_VIEWED_PAGES_KEY,
    queryFn: ({ signal }) => getRecentlyViewedPages(signal),
    gcTime: 0,
    refetchOnMount: "always",
  });
}

const recentChangesQuery = (spaceId?: string) =>
  infiniteQueryOptions({
    queryKey: ["recent-changes", spaceId],
    queryFn: ({ pageParam }) =>
      getRecentChanges({ spaceId, cursor: pageParam, limit: 15 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    refetchOnMount: true,
  });

export function useRecentChangesQuery(spaceId?: string) {
  return useInfiniteQuery(recentChangesQuery(spaceId));
}

export function prefetchRecentChanges(spaceId?: string) {
  void queryClient.prefetchInfiniteQuery(recentChangesQuery(spaceId));
}

type CreatedByParams = { userId?: string; spaceId?: string };

const createdByQuery = ({ userId, spaceId }: CreatedByParams = {}) =>
  infiniteQueryOptions({
    queryKey: ["pages-created-by-user", { userId, spaceId }],
    queryFn: ({ pageParam }) => getCreatedByPages({ userId, spaceId, cursor: pageParam, limit: 15 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    refetchOnMount: true,
  });

export function useCreatedByQuery(params?: CreatedByParams) {
  return useInfiniteQuery(createdByQuery(params));
}

export function prefetchCreatedBy(params?: CreatedByParams) {
  void queryClient.prefetchInfiniteQuery(createdByQuery(params));
}

export function useDeletedPagesQuery(
  spaceId: string,
  params?: QueryParams,
): UseQueryResult<IPagination<IPage>, Error> {
  return useQuery({
    queryKey: ["trash-list", spaceId, params],
    queryFn: () => getDeletedPages(spaceId, params),
    enabled: !!spaceId,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    staleTime: 0,
  });
}

function getChildrenCacheKeys(
  parentPageId: string | null,
  spaceId: string,
): QueryKey[] {
  if (parentPageId === null) {
    return [["root-sidebar-pages", spaceId]];
  }
  return queryClient
    .getQueriesData({
      predicate: (query) =>
        query.queryKey[0] === "sidebar-pages" &&
        (query.queryKey[1] as { pageId?: string })?.pageId === parentPageId,
    })
    .map(([key]) => key);
}

export function invalidateOnCreatePage(data: Partial<IPage>) {
  const newPage: Partial<IPage> = {
    creatorId: data.creatorId,
    hasChildren: data.hasChildren,
    icon: data.icon,
    id: data.id,
    parentPageId: data.parentPageId,
    position: data.position,
    slugId: data.slugId,
    spaceId: data.spaceId,
    title: data.title,
    updatedAt: data.updatedAt,
  };

  //update all sidebar pages
  getChildrenCacheKeys(data.parentPageId, data.spaceId).forEach((queryKey) => {
    queryClient.setQueryData<InfiniteData<IPagination<Partial<IPage>>>>(
      queryKey,
      (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page, index) => {
            if (index === old.pages.length - 1) {
              return {
                ...page,
                items: [...page.items, newPage],
              };
            }
            return page;
          }),
        };
      },
    );
  });

  //update sidebar haschildren
  if (data.parentPageId !== null) {
    //update sub sidebar pages haschildern
    const subSideBarMatches = queryClient.getQueriesData({
      queryKey: ["sidebar-pages"],
      exact: false,
    });

    subSideBarMatches.forEach(([key, d]) => {
      queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(key, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((sidebarPage: IPage) =>
              sidebarPage.id === data.parentPageId
                ? { ...sidebarPage, hasChildren: true }
                : sidebarPage,
            ),
          })),
        };
      });
    });

    //update root sidebar pages haschildern
    const rootSideBarMatches = queryClient.getQueriesData({
      queryKey: ["root-sidebar-pages", data.spaceId],
      exact: false,
    });

    rootSideBarMatches.forEach(([key, d]) => {
      queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(key, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((sidebarPage: IPage) =>
              sidebarPage.id === data.parentPageId
                ? { ...sidebarPage, hasChildren: true }
                : sidebarPage,
            ),
          })),
        };
      });
    });
  }

  //update recent changes
  queryClient.invalidateQueries({
    queryKey: ["recent-changes", data.spaceId],
  });
}

export function invalidateOnUpdatePage(
  spaceId: string,
  parentPageId: string,
  id: string,
  title: string,
  icon: string,
  updatedAt?: Date,
) {
  //update all sidebar pages
  getChildrenCacheKeys(parentPageId, spaceId).forEach((queryKey) => {
    queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(
      queryKey,
      (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((sidebarPage: IPage) =>
              sidebarPage.id === id
                ? {
                    ...sidebarPage,
                    ...(title !== undefined ? { title } : {}),
                    ...(icon !== undefined ? { icon } : {}),
                    ...(updatedAt && { updatedAt }),
                  }
                : sidebarPage,
            ),
          })),
        };
      },
    );
  });

  //update recent changes
  queryClient.invalidateQueries({
    queryKey: ["recent-changes", spaceId],
  });
}

export function updateCacheOnMovePage(
  spaceId: string,
  pageId: string,
  oldParentId: string | null,
  newParentId: string | null,
  pageData: Partial<IPage>,
) {
  // Remove page from old parent's cache
  getChildrenCacheKeys(oldParentId, spaceId).forEach((oldQueryKey) => {
    queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(
      oldQueryKey,
      (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== pageId),
          })),
        };
      },
    );
  });

  // Update old parent's hasChildren flag if it has no more children
  if (oldParentId !== null) {
    const oldParentCache = queryClient.getQueryData<
      InfiniteData<IPagination<IPage>>
    >(["sidebar-pages", { pageId: oldParentId, spaceId }]);

    const remainingChildren =
      oldParentCache?.pages.flatMap((p) => p.items).length ?? 0;

    if (oldParentCache && remainingChildren === 0) {
      // Update hasChildren in all caches where old parent appears
      const allSideBarMatches = queryClient.getQueriesData({
        predicate: (query) =>
          query.queryKey[0] === "root-sidebar-pages" ||
          query.queryKey[0] === "sidebar-pages",
      });

      allSideBarMatches.forEach(([key]) => {
        queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(
          key,
          (old) => {
            if (!old) return old;
            return {
              ...old,
              pages: old.pages.map((page) => ({
                ...page,
                items: page.items.map((item) =>
                  item.id === oldParentId
                    ? { ...item, hasChildren: false }
                    : item,
                ),
              })),
            };
          },
        );
      });
    }
  }

  // Add page to new parent's cache
  getChildrenCacheKeys(newParentId, spaceId).forEach((newQueryKey) => {
    queryClient.setQueryData<InfiniteData<IPagination<Partial<IPage>>>>(
      newQueryKey,
      (old) => {
        if (!old) return old;

        // Check if page already exists in new location
        const exists = old.pages.some((page) =>
          page.items.some((item) => item.id === pageId),
        );
        if (exists) return old;

        return {
          ...old,
          pages: old.pages.map((page, index) => {
            if (index === old.pages.length - 1) {
              return {
                ...page,
                items: [...page.items, pageData],
              };
            }
            return page;
          }),
        };
      },
    );
  });

  // Update new parent's hasChildren flag
  if (newParentId !== null) {
    const allSideBarMatches = queryClient.getQueriesData({
      predicate: (query) =>
        query.queryKey[0] === "root-sidebar-pages" ||
        query.queryKey[0] === "sidebar-pages",
    });

    allSideBarMatches.forEach(([key]) => {
      queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(key, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === newParentId ? { ...item, hasChildren: true } : item,
            ),
          })),
        };
      });
    });
  }
}

export async function refreshPageTrashQueries(spaceId?: string) {
  // A parent can be trashed or restored while its descendants are outside the loaded tree.
  const affected = ({ queryKey: [key, type, favoriteSpaceId], state }: Query) => {
    if (key === "pages") {
      const page = state.data as IPage | undefined;
      return !spaceId || !page || page.spaceId === spaceId;
    }
    if (spaceId && favoriteSpaceId && favoriteSpaceId !== spaceId) return false;
    return (
      (key === "favorites" && (type === undefined || type === "page")) ||
      (key === "favorite-ids" && type === "page")
    );
  };

  queryClient.removeQueries({ predicate: affected, type: "inactive" });
  await Promise.all([
    queryClient.resetQueries({ queryKey: NOTIFICATION_KEY }),
    queryClient.invalidateQueries({ predicate: affected }),
  ]);
}

export function invalidateOnDeletePage(pageId: string, spaceId?: string) {
  //update all sidebar pages
  const allSideBarMatches = queryClient.getQueriesData({
    predicate: (query) =>
      query.queryKey[0] === "root-sidebar-pages" ||
      query.queryKey[0] === "sidebar-pages",
  });

  allSideBarMatches.forEach(([key, d]) => {
    queryClient.setQueryData<InfiniteData<IPagination<IPage>>>(key, (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          items: page.items.filter(
            (sidebarPage: IPage) => sidebarPage.id !== pageId,
          ),
        })),
      };
    });
  });

  //update recent changes
  queryClient.invalidateQueries({
    queryKey: ["recent-changes"],
  });
  return refreshPageTrashQueries(spaceId);
}
