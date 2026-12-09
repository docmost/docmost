import { Switch, Tooltip } from "@mantine/core";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { SettingsRow } from "@/components/ui/settings-row";

export default function AiChatWorkspaceKnowledgeOnly() {
  const { t } = useTranslation();
  const hasAccess = useHasFeature(Feature.AI_CONTROLS);

  return (
    <SettingsRow
      label={
        <>
          {t("Workspace knowledge only")}
          {!hasAccess && <UpgradeBadge />}
        </>
      }
      description={t(
        "Restrict AI Chat to answering from your workspace pages and uploaded files only. It will not use outside knowledge.",
      )}
    >
      <AiChatWorkspaceKnowledgeOnlyToggle />
    </SettingsRow>
  );
}

function AiChatWorkspaceKnowledgeOnlyToggle() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(
    workspace?.settings?.ai?.chatWorkspaceKnowledgeOnly,
  );
  const hasAccess = useHasFeature(Feature.AI_CONTROLS);
  const upgradeLabel = useUpgradeLabel();

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    try {
      const updatedWorkspace = await updateWorkspace({
        aiChatWorkspaceKnowledgeOnly: value,
      });
      setChecked(value);
      setWorkspace(updatedWorkspace);
      notifications.show({ message: t("Updated successfully") });
    } catch (err: any) {
      notifications.show({
        message: err?.response?.data?.message,
        color: "red",
      });
    }
  };

  return (
    <Tooltip label={upgradeLabel} disabled={hasAccess} refProp="rootRef">
      <Switch
        defaultChecked={checked}
        onChange={handleChange}
        disabled={!hasAccess}
        aria-label={t("Toggle workspace knowledge only")}
      />
    </Tooltip>
  );
}
