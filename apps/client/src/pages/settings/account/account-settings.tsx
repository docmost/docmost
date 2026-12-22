import AccountNameForm from "@/features/user/components/account-name-form";
import ChangeEmail from "@/features/user/components/change-email";
import ChangePassword from "@/features/user/components/change-password";
import { Button, Divider, Group } from "@mantine/core";
import { useAtomValue } from "jotai";
import { Link } from "react-router-dom";
import AccountAvatar from "@/features/user/components/account-avatar";
import SettingsTitle from "@/components/settings/settings-title.tsx";
import { useTranslation } from "react-i18next";
import { AccountMfaSection } from "@/features/user/components/account-mfa-section";
import SessionList from "@/features/session/components/session-list";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getUserProfileUrl } from "@/lib/config.ts";

export default function AccountSettings() {
  const { t } = useTranslation();
  const currentUser = useAtomValue(currentUserAtom);
  const userId = currentUser?.user.id;

  return (
    <>
      <DocumentTitle title={t("My Profile")} />
      <SettingsTitle title={t("My Profile")} />

      <Group justify="space-between" wrap="nowrap">
        <AccountAvatar />
        {userId && (
          <Button variant="default" component={Link} to={getUserProfileUrl(userId)}>
            {t("View profile")}
          </Button>
        )}
      </Group>

      <AccountNameForm />

      <Divider my="lg" />

      <ChangeEmail />

      <Divider my="lg" />

      {!currentUser?.workspace?.enforceSso && (
        <>
          <ChangePassword />

          <Divider my="lg" />
        </>
      )}

      <AccountMfaSection />

      <SessionList />
    </>
  );
}
