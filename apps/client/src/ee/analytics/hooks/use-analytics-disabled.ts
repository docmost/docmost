import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";

export function useAnalyticsDisabled(): boolean {
  const workspace = useAtomValue(workspaceAtom);
  return workspace?.settings?.analytics?.disabled === true;
}

export function useDisableAnalyticsDescription() {
  const { t } = useTranslation();
  const tracksSearches = useHasFeature(Feature.WORKSPACE_ANALYTICS);
  return tracksSearches
    ? t("Stop tracking views and searches.")
    : t("Stop tracking page views.");
}
