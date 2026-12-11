import { useEffect } from "react";
import { useAtomValue } from "jotai";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { socketAtom } from "@/features/websocket/atoms/socket-atom";
import type { WebSocketEvent } from "@/features/websocket/types";
import type { SystemPagePropertyType } from "../page-property.types";

type Source = SystemPagePropertyType | "all";
type ReportOptions = { fields: { type: string }[] };

// Coalesce edits received while a report is reading, including changes to different sources.
const refreshing = new WeakMap<QueryClient, Set<Source>>();

export async function refreshPropertyReports(
  client: QueryClient,
  source: Source = "all",
) {
  const pending = refreshing.get(client);
  if (pending) {
    pending.add(source);
    return;
  }
  const queue = new Set([source]);
  refreshing.set(client, queue);
  try {
    do {
      const sources = new Set<string>(queue);
      queue.clear();
      await client.invalidateQueries({
        queryKey: ["page-property-report"],
        ...(!sources.has("all") && {
          predicate: ({ queryKey }) => {
            const report = queryKey[3] as ReportOptions | undefined;
            return !!report?.fields.some(({ type }) => sources.has(type));
          },
        }),
      });
    } while (queue.size);
  } finally {
    refreshing.delete(client);
  }
}

export function usePropertyReportUpdates() {
  const client = useQueryClient();
  const socket = useAtomValue(socketAtom);
  useEffect(() => {
    if (!socket) return;
    const reset = () =>
      void client.resetQueries({ queryKey: ["page-property-report"] });
    const onMessage = (event: WebSocketEvent) => {
      switch (event.operation) {
        case "accessChanged":
        case "moveTreeNode":
        case "deleteTreeNode":
        case "spaceArchiveUpdated":
          reset();
          break;
        case "pagePropertiesChanged":
        case "addTreeNode":
          void refreshPropertyReports(client);
          break;
        case "verificationUpdated":
          void refreshPropertyReports(client, "verificationStatus");
          break;
        case "invalidate":
          if (event.entity[0] === "page-labels")
            void refreshPropertyReports(client);
          break;
        case "updateOne":
          if (event.entity[0] !== "pages") break;
          if (event.payload.isBase === true) reset();
          else if (
            event.payload.title !== undefined ||
            event.payload.isBase === false
          )
            void refreshPropertyReports(client);
          break;
      }
    };
    socket.on("message", onMessage);
    socket.on("connect", reset);
    return () => {
      socket.off("message", onMessage);
      socket.off("connect", reset);
    };
  }, [client, socket]);
}
