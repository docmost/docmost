import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { updateUser } from "../services/user-service";
import { useAtom } from "jotai";
import { userAtom } from "../atoms/current-user-atom";
import { useState } from "react";
import { LANGUAGE_OPTIONS } from "@/lib/constants.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function AccountLanguage() {
  const { t } = useTranslation();

  return (
    <SettingsRow
      label={t("Language")}
      description={t("Choose your preferred interface language.")}
    >
      <LanguageSwitcher />
    </SettingsRow>
  );
}

function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [user, setUser] = useAtom(userAtom);
  const [language, setLanguage] = useState(
    user?.locale === "en" ? "en-US" : user?.locale,
  );

  const handleChange = async (value: string) => {
    const updatedUser = await updateUser({ locale: value });

    setLanguage(value);
    setUser(updatedUser);

    // after the switch, so the notice reads in the new language
    await i18n.changeLanguage(value);
    notifications.show({ message: t("Updated successfully") });
  };

  return (
    <Select
      aria-label={t("Language")}
      data={LANGUAGE_OPTIONS}
      value={language || "en-US"}
      onChange={handleChange}
      allowDeselect={false}
      checkIconPosition="right"
    />
  );
}
