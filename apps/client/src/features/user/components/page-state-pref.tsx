import { Button, Menu, Select, Text } from "@mantine/core";
import {
  IconChevronDown,
  IconEye,
  IconPencil,
} from "@tabler/icons-react";
import { useAtom } from "jotai";
import { userAtom } from "@/features/user/atoms/current-user-atom.ts";
import { updateUser } from "@/features/user/services/user-service.ts";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageEditMode } from "@/features/user/types/user.types.ts";
import { ResponsiveSettingsRow, ResponsiveSettingsContent, ResponsiveSettingsControl } from "@/components/ui/responsive-settings-row";
import { usePageEditMode } from "@/ee/page-verification/hooks/use-page-edit-mode";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import { OptionCheck } from "@/components/ui/option-check";
import classes from "./page-state-pref.module.css";

export default function PageStatePref() {
  const { t } = useTranslation();

  return (
    <ResponsiveSettingsRow>
      <ResponsiveSettingsContent>
        <Text size="md">{t("Default page edit mode")}</Text>
        <Text size="sm" c="dimmed">
          {t("Choose your preferred page edit mode. Avoid accidental edits.")}
        </Text>
      </ResponsiveSettingsContent>

      <ResponsiveSettingsControl>
        <PageEditModeSelect />
      </ResponsiveSettingsControl>
    </ResponsiveSettingsRow>
  );
}

function PageEditModeSelect() {
  const { t } = useTranslation();
  const [user, setUser] = useAtom(userAtom);
  const pageEditMode =
    user?.settings?.preferences?.pageEditMode ?? PageEditMode.Edit;
  const [value, setValue] = useState(pageEditMode);

  const handleChange = useCallback(
    async (newValue: string) => {
      const prevValue = value;
      setValue(newValue);
      try {
        const updatedUser = await updateUser({ pageEditMode: newValue });
        setUser(updatedUser);
      } catch {
        setValue(prevValue);
      }
    },
    [value, setUser],
  );

  useEffect(() => {
    if (pageEditMode !== value) {
      setValue(pageEditMode);
    }
  }, [pageEditMode, value]);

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
    />
  );
}

// Header variant: updates the current page's mode locally without persisting
// the preference to the server.
export function PageEditModeToggle({ pageId }: { pageId?: string }) {
  const { t } = useTranslation();
  const { editMode, changeEditMode } = usePageEditMode(pageId);

  const modes = [
    { value: PageEditMode.Edit, label: t("Editing"), Icon: IconPencil },
    { value: PageEditMode.Read, label: t("Viewing"), Icon: IconEye },
  ];
  const currentMode =
    modes.find((mode) => mode.value === editMode) ?? modes[0];

  return (
    <Menu position="bottom-start" width={160}>
      <Menu.Target>
        <Button
          size="compact-sm"
          variant="default"
          className={classes.modeButton}
          c="var(--mantine-color-dark-light-color)"
          leftSection={<currentMode.Icon size={16} />}
          rightSection={<IconChevronDown size={14} />}
        >
          {currentMode.label}
        </Button>
      </Menu.Target>

      <Menu.Dropdown>
        {modes.map(({ value, label, Icon }) => (
          <Menu.Item
            key={value}
            component={RadioMenuItem}
            aria-checked={editMode === value}
            leftSection={<Icon size={16} />}
            rightSection={editMode === value ? <OptionCheck /> : null}
            fw={editMode === value ? 500 : undefined}
            onClick={() => changeEditMode(value)}
          >
            {label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
