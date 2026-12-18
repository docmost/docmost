import { Select } from "@mantine/core";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { getApiErrorMessage } from "@/lib/api-error.ts";
import { PageEditMode } from "@/features/user/types/user.types.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function WorkspaceDefaultPageEditMode() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Default page edit mode")}
      description={t(
        "Choose the page edit mode new members start with. Existing members are not affected.",
      )}
    >
      <DefaultPageEditModeControl />
    </SettingsRow>
  );
}

function DefaultPageEditModeControl() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const defaultPageEditMode =
    workspace?.settings?.defaultPageEditMode ?? PageEditMode.Edit;
  const [value, setValue] = useState<string>(defaultPageEditMode);

  const handleChange = async (newValue: string) => {
    const prevValue = value;
    setValue(newValue);
    try {
      const updatedWorkspace = await updateWorkspace({
        defaultPageEditMode: newValue,
      });
      setWorkspace(updatedWorkspace);
      notifications.show({ message: t("Updated successfully") });
    } catch (err) {
      setValue(prevValue);
      notifications.show({
        message: getApiErrorMessage(err, t("Failed to update setting")),
        color: "red",
      });
    }
  };

  useEffect(() => {
    if (defaultPageEditMode !== value) {
      setValue(defaultPageEditMode);
    }
  }, [defaultPageEditMode, value]);

  return (
    <Select
      aria-label={t("Default page edit mode")}
      data={[
        { label: t("Editing"), value: PageEditMode.Edit },
        { label: t("Viewing"), value: PageEditMode.Read },
      ]}
      value={value}
      onChange={handleChange}
      allowDeselect={false}
      checkIconPosition="right"
      w={220}
    />
  );
}
