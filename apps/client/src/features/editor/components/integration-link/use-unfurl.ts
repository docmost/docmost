import { useQuery } from "@tanstack/react-query";
import type { StorageAccess } from "@/features/cloud-storage/storage-access";
import { providerNames } from "@/features/cloud-storage/storage-service";
import { isCloudStorageProvider } from "@docmost/editor-ext";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { unfurlUrl } from "@/features/integration/services/integration-service";
import {
  UnfurlNeedsConnection,
  UnfurlResult,
} from "@/features/integration/types/integration.types";

const UNFURL_STALE_TIME = 5 * 60 * 1000; // mirrors the server-side Redis TTL

export type UnfurlState =
  | { state: "anonymous" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "needsConnection"; needsConnection: UnfurlNeedsConnection }
  | { state: "loaded"; data: UnfurlResult };

// Fetched per viewer and never written into the doc, so each viewer's third-party access applies.
export function useUnfurl(url: string, access?: StorageAccess, provider?: string): UnfurlState {
  const currentUser = useAtomValue(currentUserAtom);
  const isAuthenticated = Boolean(currentUser?.user);

  // Slack access can change outside Docmost while the page is closed.
  const isSlack = provider === "slack";
  const query = useQuery({
    queryKey: access ? ["cloud-storage", access.state === "ready" ? access.session.key : null, "unfurl", url] : ["unfurl", url],
    gcTime: access || isSlack ? 0 : undefined,
    ...(isSlack && { refetchOnMount: "always" as const }),
    queryFn: () => unfurlUrl({ url }),
    enabled: isAuthenticated && Boolean(url) && (!access || access.state === "ready"),
    staleTime: UNFURL_STALE_TIME,
    retry: false,
  });

  if (!isAuthenticated || !url) {
    return { state: "anonymous" };
  }
  if (access && access.state !== "ready") {
    if (access.state === "needs_connection" && isCloudStorageProvider(provider)) {
      return { state: "needsConnection", needsConnection: {
        needsConnection: true, integrationId: access.integrationId, integrationType: provider,
        integrationName: providerNames[provider], title: providerNames[provider],
      } };
    }
    return { state: access.state === "loading" ? "loading" : "anonymous" };
  }
  if (query.isPending || (isSlack && query.isFetching)) {
    return { state: "loading" };
  }
  if (query.isError || !query.data) {
    return { state: "error" };
  }
  if ("needsConnection" in query.data) {
    return { state: "needsConnection", needsConnection: query.data };
  }
  return { state: "loaded", data: query.data };
}
