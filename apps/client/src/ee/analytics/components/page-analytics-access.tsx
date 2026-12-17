import { Select, Text, Tooltip } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/ui/settings-row";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { updateWorkspace } from "@/features/workspace/services/workspace-service";
import type { PageAnalyticsAccessLevel } from "@/features/workspace/types/workspace.types";
import { getApiErrorMessage } from "@/lib/api-error";

export default function PageAnalyticsAccess() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const value = workspace?.settings?.analytics?.pageAccess ?? "editors";
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: (pageAnalyticsAccess: PageAnalyticsAccessLevel) =>
      updateWorkspace({ pageAnalyticsAccess }),
    onSuccess: (updatedWorkspace) => {
      setWorkspace(updatedWorkspace);
      // refresh cached page permissions
      void queryClient.resetQueries({ queryKey: ["pages"] });
      notifications.show({ message: t("Updated successfully") });
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to update setting")),
        color: "red",
      });
    },
  });

  const handleChange = (next: PageAnalyticsAccessLevel | null) => {
    if (!next || next === value) return;

    const messages = {
      everyone: t("Anyone with page access can see who viewed it."),
      editors: t("Only page editors can see who viewed the page."),
      admins: t("Only admins with edit access can see who viewed the page."),
    };
    const restricting = next === "admins" || value === "everyone";
    modals.openConfirmModal({
      title: t("Change page analytics access?"),
      children: <Text size="sm">{messages[next]}</Text>,
      centered: true,
      labels: { confirm: t("Confirm"), cancel: t("Cancel") },
      confirmProps: restricting ? { color: "red" } : {},
      onConfirm: () => mutate(next),
    });
  };

  const label = t("Who can view page analytics");
  return (
    <SettingsRow
      label={label}
      description={t("Includes viewer names and view history.")}
    >
      <Tooltip label={upgradeLabel} disabled={hasAnalytics}>
        <Select<PageAnalyticsAccessLevel>
          aria-label={label}
          data={[
            { value: "everyone", label: t("Everyone with page access") },
            { value: "editors", label: t("Anyone who can edit the page") },
            { value: "admins", label: t("Space and workspace admins") },
          ]}
          value={value}
          onChange={handleChange}
          disabled={!hasAnalytics || isPending}
          allowDeselect={false}
          checkIconPosition="right"
          w={300}
          maw="100%"
        />
      </Tooltip>
    </SettingsRow>
  );
}
