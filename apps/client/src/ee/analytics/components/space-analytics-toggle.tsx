import { Switch, Text, Tooltip } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/ui/settings-row";
import {
  useAnalyticsDisabled,
  useDisableAnalyticsDescription,
} from "@/ee/analytics/hooks/use-analytics-disabled";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { useUpdateSpaceMutation } from "@/features/space/queries/space-query";
import type { ISpace } from "@/features/space/types/space.types";

export default function SpaceAnalyticsToggle({ space }: { space: ISpace }) {
  const { t } = useTranslation();
  const workspaceDisabled = useAnalyticsDisabled();
  const description = useDisableAnalyticsDescription();
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();
  const { mutate, isPending } = useUpdateSpaceMutation();
  const label = t("Disable analytics");
  const workspaceMessage = t("Analytics is disabled in this workspace");

  const confirmChange = (disableAnalytics: boolean) => {
    modals.openConfirmModal({
      title: disableAnalytics ? label : t("Enable analytics"),
      children: (
        <Text size="sm">
          {disableAnalytics
            ? t("This space will be hidden from reports.")
            : t("Reports will show this space’s history again.")}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Confirm"), cancel: t("Cancel") },
      confirmProps: disableAnalytics ? { color: "red" } : {},
      onConfirm: () => mutate({ spaceId: space.id, disableAnalytics }),
    });
  };

  return (
    <SettingsRow
      label={label}
      description={workspaceDisabled ? workspaceMessage : description}
    >
      <Tooltip
        label={workspaceDisabled ? workspaceMessage : upgradeLabel}
        disabled={hasAnalytics && !workspaceDisabled}
        refProp="rootRef"
      >
        <Switch
          size="xs"
          aria-label={label}
          checked={
            workspaceDisabled || space.settings?.analytics?.disabled === true
          }
          disabled={!hasAnalytics || workspaceDisabled || isPending}
          onChange={(event) => confirmChange(event.currentTarget.checked)}
        />
      </Tooltip>
    </SettingsRow>
  );
}
