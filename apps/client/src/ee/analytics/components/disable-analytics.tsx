import { Text, Switch, Tooltip } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function DisableAnalytics() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Disable analytics")}
      description={t("Stop recording page views and hide analytics.")}
    >
      <DisableAnalyticsToggle />
    </SettingsRow>
  );
}

function DisableAnalyticsToggle() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(
    workspace?.settings?.analytics?.disabled === true,
  );
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();

  const applyChange = async (value: boolean) => {
    try {
      const updatedWorkspace = await updateWorkspace({
        disableAnalytics: value,
      });
      setChecked(value);
      setWorkspace(updatedWorkspace);
      notifications.show({ message: t("Updated successfully") });
    } catch (err) {
      notifications.show({
        message: err?.response?.data?.message,
        color: "red",
      });
    }
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;

    modals.openConfirmModal({
      title: value ? t("Disable analytics") : t("Enable analytics"),
      children: (
        <Text size="sm">
          {value
            ? t(
                "Are you sure you want to disable analytics? Page views and searches will no longer be recorded.",
              )
            : t(
                "Are you sure you want to enable analytics? Page views and searches will be recorded.",
              )}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Confirm"), cancel: t("Cancel") },
      confirmProps: value ? { color: "red" } : {},
      onConfirm: () => applyChange(value),
    });
  };

  return (
    <Tooltip label={upgradeLabel} disabled={hasAnalytics} refProp="rootRef">
      <Switch
        checked={checked}
        onChange={handleChange}
        disabled={!hasAnalytics}
        aria-label={t("Toggle analytics")}
      />
    </Tooltip>
  );
}
