import { getDefaultStore } from "jotai";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { isCloud } from "@/lib/config";
import { isIntegrationInstalled } from "@/features/integration/utils/installed-integrations";
import type { CloudStorageProvider } from "@docmost/editor-ext";

export function canInsertStorage(provider: CloudStorageProvider) {
  return (
    !isCloud() &&
    !!getDefaultStore().get(entitlementAtom)?.features.includes(Feature.INTEGRATIONS_ADVANCED) &&
    isIntegrationInstalled(provider)
  );
}
