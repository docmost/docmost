import { Switch, Tooltip } from "@mantine/core";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function AllowMemberTemplates() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Allow members to create templates")}
      description={t(
        "Allow non-admin members to create and manage templates in their spaces.",
      )}
    >
      <AllowMemberTemplatesToggle />
    </SettingsRow>
  );
}

function AllowMemberTemplatesToggle() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(
    workspace?.settings?.templates?.allowMemberTemplates === true,
  );
  const hasTemplates = useHasFeature(Feature.TEMPLATES);
  const upgradeLabel = useUpgradeLabel();

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    try {
      const updatedWorkspace = await updateWorkspace({
        allowMemberTemplates: value,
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

  return (
    <Tooltip label={upgradeLabel} disabled={hasTemplates} refProp="rootRef">
      <Switch
        checked={checked}
        onChange={handleChange}
        disabled={!hasTemplates}
        aria-label={t("Toggle allow members to create templates")}
      />
    </Tooltip>
  );
}
