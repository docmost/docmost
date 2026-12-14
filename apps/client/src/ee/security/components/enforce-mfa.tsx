import {
  Switch,
  MantineSize,
  Title,
  Tooltip,
} from "@mantine/core";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { useHasFeature } from "@/ee/hooks/use-feature.ts";
import { Feature } from "@/ee/features.ts";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function EnforceMfa() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Enforce two-factor authentication")}
      description={t(
        "Once enforced, all members must enable two-factor authentication to access the workspace.",
      )}
    >
      <EnforceMfaToggle />
    </SettingsRow>
  );
}

interface EnforceMfaToggleProps {
  size?: MantineSize;
  label?: string;
}
export function EnforceMfaToggle({ size, label }: EnforceMfaToggleProps) {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(workspace?.enforceMfa);
  const hasAccess = useHasFeature(Feature.MFA);
  const upgradeLabel = useUpgradeLabel();

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    try {
      const updatedWorkspace = await updateWorkspace({ enforceMfa: value });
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
    <Tooltip label={upgradeLabel} disabled={hasAccess} refProp="rootRef">
      <Switch
        size={size}
        label={label}
        labelPosition="left"
        defaultChecked={checked}
        onChange={handleChange}
        disabled={!hasAccess}
        aria-label={t("Toggle MFA enforcement")}
      />
    </Tooltip>
  );
}
