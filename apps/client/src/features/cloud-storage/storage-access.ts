import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { matchRoutes, useLocation } from "react-router-dom";
import type { CloudStorageProvider } from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { getMyConnections } from "@/features/integration/services/integration-service";
import { useInstalledIntegrations } from "@/features/integration/queries/integration-query";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { isCloud } from "@/lib/config";

export type StorageSession = { provider: CloudStorageProvider; key: string };
export type StorageAccess =
  | { state: "static" | "loading" | "not_installed" }
  | { state: "error"; retry: () => void }
  | { state: "needs_connection"; integrationId: string }
  | { state: "ready"; session: StorageSession };

const publicStorageRoutes = [{ path: "/share/*" }, { path: "/docs/*" }, { path: "/forms/*" }];

export function useStorageAccess(provider?: CloudStorageProvider): StorageAccess {
  const current = useAtomValue(currentUserAtom);
  const licensed = useHasFeature(Feature.INTEGRATIONS_ADVANCED);
  const location = useLocation();
  const publicPage = matchRoutes(publicStorageRoutes, location) !== null;
  const staticOnly = !provider || !current?.user?.id || publicPage || isCloud();
  const enabled = !staticOnly && licensed;
  const installed = useInstalledIntegrations(enabled);
  const installation = installed.data?.find(
    (item) => item.type === provider && item.workspaceId === current?.workspace?.id,
  );
  const connections = useQuery({
    queryKey: ["my-connections", current?.workspace?.id, current?.user?.id],
    queryFn: getMyConnections,
    enabled: enabled && !!installation,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
    gcTime: 0,
  });

  if (staticOnly) return { state: "static" };
  if (!licensed) return { state: "not_installed" };
  if (installed.isError) return { state: "error", retry: () => void installed.refetch() };
  if (installed.isPending) return { state: "loading" };
  if (!installation) return { state: "not_installed" };
  if (connections.isError) return { state: "error", retry: () => void connections.refetch() };
  if (connections.isPending) return { state: "loading" };
  const connection = connections.data.find(
    (item) => item.integrationId === installation.id && !item.invalidatedAt,
  );
  if (!connection) return { state: "needs_connection", integrationId: installation.id };
  const key = JSON.stringify([
    provider,
    current.workspace.id,
    current.user.id,
    installation.id,
    connection.updatedAt ?? connection.connectedAt,
  ]);
  return { state: "ready", session: { provider, key } };
}
