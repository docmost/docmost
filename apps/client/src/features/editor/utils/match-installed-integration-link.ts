import { isCloudStorageProvider, matchIntegrationLink } from "@docmost/editor-ext";
import { canInsertStorage } from "@/features/cloud-storage/storage-availability";
import type { Integration } from "@/features/integration/types/integration.types";
import { queryClient } from "@/main.tsx";

// Reads the cache the page editor prefetches; a cold cache keeps an ordinary link.
export function matchInstalledIntegrationLink(url: string) {
  const installed =
    queryClient.getQueryData<Integration[]>(["installed-integrations"]) ?? [];
  const unfurlHosts = Object.fromEntries(
    installed
      .filter((integration) => integration.unfurlHosts)
      .map((integration) => [integration.type, integration.unfurlHosts]),
  );
  const match = matchIntegrationLink(url, unfurlHosts);
  if (match && isCloudStorageProvider(match.provider) && !canInsertStorage(match.provider)) return null;
  return match && installed.some((integration) => integration.type === match.provider)
    ? match
    : null;
}
