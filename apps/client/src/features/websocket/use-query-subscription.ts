import React from "react";
import { refreshPropertyReports } from "@/ee/page-properties/report/refresh-property-reports";
import { socketAtom } from "@/features/websocket/atoms/socket-atom.ts";
import { useAtom } from "jotai";
import { InfiniteData, useQueryClient } from "@tanstack/react-query";
import { WebSocketEvent } from "@/features/websocket/types";
import { IPage } from "../page/types/page.types";
import { IPagination } from "@/lib/types";
import {
  invalidateOnCreatePage,
  invalidateOnDeletePage,
  refreshPageTrashQueries,
  updateCacheOnMovePage,
  invalidateOnUpdatePage,
} from "../page/queries/page-query";
import { RQ_KEY } from "../comment/queries/comment-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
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

export const useQuerySubscription = () => {
  const queryClient = useQueryClient();
  const [socket] = useAtom(socketAtom);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const navigateRef = React.useRef(navigate);
  const tRef = React.useRef(t);
  navigateRef.current = navigate;
  tRef.current = t;

  React.useEffect(() => {
    const refreshPageProperties = () => {
      void queryClient.resetQueries({ queryKey: ["page-properties"] });
      void queryClient.resetQueries({
        queryKey: ["page-verification-changes"],
      });
      void queryClient.resetQueries({ queryKey: ["page-property-report"] });
    };
    const onMessage = (data: WebSocketEvent) => {
      let entity = null;

      switch (data.operation) {
        case "pagePropertiesChanged":
          void queryClient.invalidateQueries({
            predicate: ({ queryKey }) =>
              queryKey[0] === "page-properties" && queryKey[2] === data.pageId,
          });
          void queryClient.invalidateQueries({
            queryKey: ["page-verification-changes", data.pageId],
          });
          void refreshPropertyReports(queryClient);
          break;
        case "accessChanged":
          refreshPageProperties();
          break;
        case "invalidate":
          if (data.entity[0] === "page-labels")
            void refreshPropertyReports(queryClient);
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
          void refreshPropertyReports(queryClient);
          invalidateOnCreatePage(data.payload.data);
          if (data.payload.restored) refreshPageTrashQueries(data.spaceId);
          break;
        case "moveTreeNode":
          void queryClient.resetQueries({ queryKey: ["page-property-report"] });
          updateCacheOnMovePage(
            data.spaceId,
            data.payload.id,
            data.payload.oldParentId,
            data.payload.parentId,
            data.payload.pageData,
          );
          break;
        case "deleteTreeNode":
          void queryClient.resetQueries({ queryKey: ["page-property-report"] });
          invalidateOnDeletePage(data.payload.node.id, data.spaceId);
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
            if (data.payload.isBase === true) {
              void queryClient.resetQueries({
                queryKey: ["page-property-report"],
              });
            } else if (
              data.payload.title !== undefined ||
              data.payload.isBase === false
            ) {
              void refreshPropertyReports(queryClient);
            }
            invalidateOnUpdatePage(
              data.spaceId,
              data.payload.parentPageId,
              data.id,
              data.payload.title,
              data.payload.icon,
            );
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
          void queryClient.resetQueries({ queryKey: ["page-property-report"] });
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
              message: tRef.current("This space was deleted"),
            });
          }
          break;
        }
      }
    };
    socket?.on("message", onMessage);
    socket?.on("connect", refreshPageProperties);
    return () => {
      socket?.off("message", onMessage);
      socket?.off("connect", refreshPageProperties);
    };
  }, [queryClient, socket]);
};
