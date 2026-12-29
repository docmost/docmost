import React from "react";
import {
  refreshChangedProperties,
  refreshSystemPageProperties,
} from "@/ee/page-properties/refresh-system-page-properties";
import type { IPageVerificationInfo } from "@/ee/page-verification/types/page-verification.types";
import { socketAtom } from "@/features/websocket/atoms/socket-atom.ts";
import { useAtom } from "jotai";
import { InfiniteData, useQueryClient } from "@tanstack/react-query";
import { WebSocketEvent } from "@/features/websocket/types";
import { IPage } from "../page/types/page.types";
import { IPagination } from "@/lib/types";
import {
  RECENTLY_VIEWED_PAGES_KEY,
  refreshPageLists,
  updateCacheOnCreatePage,
  updateCacheOnDeletePage,
  updateCacheOnMovePage,
  updateCacheOnUpdatePage,
} from "../page/queries/page-query";
import { RQ_KEY } from "../comment/queries/comment-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useThrottledCallback } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import APP_ROUTE from "@/lib/app-route";
import { isInsideSpace } from "../space/space.utils";
import { ISpace } from "../space/types/space.types";
import {
  applySpaceArchiveChange,
  applySpaceRemoval,
  DELETE_SPACE_MUTATION_KEY,
} from "../space/queries/space-query";
import { IComment } from "@/features/comment/types/comment.types";

const PAGE_LISTS_REFRESH_INTERVAL_MS = 2000;

export const useQuerySubscription = () => {
  const queryClient = useQueryClient();
  const [socket] = useAtom(socketAtom);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const navigateRef = React.useRef(navigate);
  const tRef = React.useRef(t);
  React.useLayoutEffect(() => {
    navigateRef.current = navigate;
    tRef.current = t;
  }, [navigate, t]);
  const changedSpaces = React.useRef(new Map<string, boolean>());
  // a script can change many pages in a row
  const refreshChangedSpaces = useThrottledCallback(() => {
    changedSpaces.current.forEach((trashChanged, spaceId) => {
      void refreshPageLists(spaceId, trashChanged);
    });
    changedSpaces.current.clear();
  }, PAGE_LISTS_REFRESH_INTERVAL_MS);

  React.useEffect(() => {
    const refreshAccess = (resetAnalytics = true) => {
      void queryClient.resetQueries({ queryKey: RECENTLY_VIEWED_PAGES_KEY });
      if (resetAnalytics) {
        void queryClient.resetQueries({ queryKey: ["analytics"] });
      }
      void queryClient.resetQueries({ queryKey: ["page-properties"] });
      void queryClient.resetQueries({
        queryKey: ["page-verification-revision"],
      });
      void queryClient.resetQueries({
        queryKey: ["page-verification-changes"],
      });
    };
    // The initial connection can finish after the page has loaded its analytics.
    let hasConnected = socket?.connected ?? false;
    const onConnect = () => {
      refreshAccess(hasConnected);
      hasConnected = true;
    };
    const onPageChange = (spaceId: string, trashChanged = false) => {
      const changed = changedSpaces.current;
      changed.set(spaceId, trashChanged || !!changed.get(spaceId));
      refreshChangedSpaces();
    };
    const onMessage = (data: WebSocketEvent) => {
      let entity = null;

      switch (data.operation) {
        case "pagePropertiesChanged": {
          refreshChangedProperties(queryClient, data.pageId, data.propertyIds);
          void queryClient.invalidateQueries({
            queryKey: ["page-verification-changes", data.pageId],
          });
          break;
        }
        case "accessChanged":
          refreshAccess();
          // A change in space role can change who manages an existing review
          // even if the user's document editing permissions stay the same.
          void queryClient.invalidateQueries({
            queryKey: ["page-verification-info"],
            predicate: ({ state }) =>
              !!(state.data as IPageVerificationInfo | undefined)?.permissions,
          });
          break;
        case "invalidate":
          if (data.entity[0] === "page-labels")
            void refreshSystemPageProperties(
              queryClient,
              "pageLabels",
              data.id,
            );
          queryClient.invalidateQueries({
            queryKey: [...data.entity, data.id].filter(Boolean),
          });
          break;
        case "commentCreated": {
          const createCache = queryClient.getQueryData(RQ_KEY(data.pageId)) as
            | InfiniteData<IPagination<IComment>>
            | undefined;

          if (createCache && createCache.pages.length > 0) {
            const alreadyExists = createCache.pages.some((page) =>
              page.items.some((c) => c.id === data.comment.id),
            );
            if (alreadyExists) break;

            const lastIdx = createCache.pages.length - 1;
            queryClient.setQueryData(RQ_KEY(data.pageId), {
              ...createCache,
              pages: createCache.pages.map((page, i) =>
                i === lastIdx
                  ? { ...page, items: [...page.items, data.comment] }
                  : page,
              ),
            });
          }
          break;
        }
        case "commentUpdated":
        case "commentResolved": {
          const updateCache = queryClient.getQueryData(RQ_KEY(data.pageId)) as
            | InfiniteData<IPagination<IComment>>
            | undefined;

          if (updateCache) {
            queryClient.setQueryData(RQ_KEY(data.pageId), {
              ...updateCache,
              pages: updateCache.pages.map((page) => ({
                ...page,
                items: page.items.map((comment) =>
                  comment.id === data.comment.id ? data.comment : comment,
                ),
              })),
            });
          }
          break;
        }
        case "commentDeleted": {
          const deleteCache = queryClient.getQueryData(RQ_KEY(data.pageId)) as
            | InfiniteData<IPagination<IComment>>
            | undefined;

          if (deleteCache) {
            queryClient.setQueryData(RQ_KEY(data.pageId), {
              ...deleteCache,
              pages: deleteCache.pages.map((page) => ({
                ...page,
                items: page.items.filter(
                  (comment) => comment.id !== data.commentId,
                ),
              })),
            });
          }
          break;
        }
        case "addTreeNode":
          updateCacheOnCreatePage({
            ...data.payload.data,
            title: data.payload.data.name,
          });
          onPageChange(data.spaceId, data.payload.restored);
          break;
        case "moveTreeNode":
          updateCacheOnMovePage(
            data.spaceId,
            data.payload.id,
            data.payload.oldParentId,
            data.payload.parentId,
            data.payload.pageData,
          );
          break;
        case "deleteTreeNode":
          updateCacheOnDeletePage(data.payload.node.id);
          onPageChange(data.spaceId, true);
          break;
        case "updateOne": {
          entity = data.entity[0];
          const keyIds =
            entity === "pages" ? [data.payload.slugId, data.id] : [data.id];

          for (const keyId of keyIds) {
            if (!keyId) continue;
            const cached = queryClient.getQueryData<Record<string, unknown>>([
              ...data.entity,
              keyId,
            ]);
            if (cached) {
              queryClient.setQueryData([...data.entity, keyId], {
                ...cached,
                ...data.payload,
              });
            }
          }

          if (entity === "pages") {
            updateCacheOnUpdatePage(
              data.spaceId,
              data.payload.parentPageId,
              data.id,
              data.payload.title,
              data.payload.icon,
              data.payload.updatedAt,
            );
            onPageChange(data.spaceId);
          }
          break;
        }
        case "refetchRootTreeNodeEvent": {
          const spaceId = data.spaceId;
          queryClient.refetchQueries({
            queryKey: ["root-sidebar-pages", spaceId],
          });

          queryClient.invalidateQueries({
            queryKey: ["recent-changes", spaceId],
          });
          break;
        }
        case "verificationUpdated":
          // An open comparison supplies the revision it displays. A background
          // event must not substitute a different revision under a reviewer.
          void queryClient.invalidateQueries({
            queryKey: ["page-verification-revision", data.pageId],
            refetchType: "none",
          });
          void queryClient.invalidateQueries({
            queryKey: ["page-verification-changes", data.pageId],
          });
          void refreshSystemPageProperties(
            queryClient,
            "verificationStatus",
            data.pageId,
          );
          queryClient.invalidateQueries({
            queryKey: ["page-verification-info", data.pageId],
          });
          break;
        case "spaceArchiveUpdated":
          applySpaceArchiveChange(
            queryClient,
            data.spaceId,
            data.archivedAt,
            data.archivedBy ?? null,
          );
          break;
        case "spaceDeleted": {
          const slug = queryClient
            .getQueriesData<ISpace>({ queryKey: ["space"] })
            .find(([, cached]) => cached?.id === data.spaceId)?.[1]?.slug;
          // this tab's own delete navigates and shows its toast itself
          const deletingHere =
            queryClient.isMutating({
              mutationKey: DELETE_SPACE_MUTATION_KEY,
              predicate: (mutation) =>
                (mutation.state.variables as Partial<ISpace>)?.id ===
                data.spaceId,
            }) > 0;
          applySpaceRemoval(queryClient, data.spaceId);
          if (
            !deletingHere &&
            slug &&
            isInsideSpace(window.location.pathname, slug)
          ) {
            navigateRef.current(APP_ROUTE.HOME);
            notifications.show({
              // a notice, not a success, so no tick
              color: "gray",
              message: tRef.current("This space was deleted"),
            });
          }
          break;
        }
      }
    };
    socket?.on("message", onMessage);
    socket?.on("connect", onConnect);
    return () => {
      socket?.off("message", onMessage);
      socket?.off("connect", onConnect);
    };
  }, [queryClient, socket, refreshChangedSpaces]);
};
