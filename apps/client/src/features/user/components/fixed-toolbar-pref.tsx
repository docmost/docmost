import { userAtom } from "@/features/user/atoms/current-user-atom";
import { updateUser } from "@/features/user/services/user-service";
import { Switch } from "@mantine/core";
import { useAtom } from "jotai";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { SettingsRow } from "@/components/ui/settings-row";

export default function FixedToolbarPref() {
  const { t } = useTranslation();
  const [user, setUser] = useAtom(userAtom);
  const [checked, setChecked] = useState(
    user.settings?.preferences?.editorToolbar ?? false,
  );

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    setChecked(value);
    try {
      const updatedUser = await updateUser({ editorToolbar: value });
      setUser(updatedUser);
      notifications.show({ message: t("Updated successfully") });
    } catch {
      setChecked(!value);
    }
  };

  return (
    <SettingsRow
      label={t("Fixed editor toolbar")}
      description={t(
        "Show a formatting toolbar above the editor with quick access to common actions.",
      )}
    >
      <Switch
        labelPosition="left"
        defaultChecked={checked}
        onChange={handleChange}
        aria-label={t("Toggle fixed editor toolbar")}
      />
    </SettingsRow>
  );
}
