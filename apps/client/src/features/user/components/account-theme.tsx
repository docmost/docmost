import {
  useMantineColorScheme,
  Select,
  MantineColorScheme,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { SettingsRow } from "@/components/ui/settings-row";

export default function AccountTheme() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Theme")}
      description={t("Choose your preferred color scheme.")}
    >
      <ThemeSwitcher />
    </SettingsRow>
  );
}

function ThemeSwitcher() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();

  const handleChange = (value: MantineColorScheme) => {
    setColorScheme(value);
    notifications.show({ message: t("Updated successfully") });
  };

  return (
    <Select
      aria-label={t("Theme")}
      data={[
        { value: "light", label: t("Light") },
        { value: "dark", label: t("Dark") },
        { value: "auto", label: t("System settings") },
      ]}
      value={colorScheme}
      onChange={handleChange}
      allowDeselect={false}
      checkIconPosition="right"
    />
  );
}
