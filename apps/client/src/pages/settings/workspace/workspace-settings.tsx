import SettingsTitle from "@/components/settings/settings-title.tsx";
import WorkspaceNameForm from "@/features/workspace/components/settings/components/workspace-name-form";
import WorkspaceIcon from "@/features/workspace/components/settings/components/workspace-icon.tsx";
import { useTranslation } from "react-i18next";
import { isBetaPublicSpaces, isCloud } from "@/lib/config.ts";
import ManageHostname from "@/ee/components/manage-hostname.tsx";
import { Divider, Title } from "@mantine/core";
import DisableAnalytics from "@/ee/analytics/components/disable-analytics";
import PageAnalyticsAccess from "@/ee/analytics/components/page-analytics-access";
import AnalyticsRetention from "@/ee/analytics/components/analytics-retention";
import AllowMemberTemplates from "@/ee/security/components/allow-member-templates.tsx";
import WorkspaceDefaultPageEditMode from "@/features/workspace/components/settings/components/workspace-default-page-edit-mode.tsx";
import WorkspaceDefaultLanguage from "@/features/workspace/components/settings/components/workspace-default-language.tsx";
import PersonalSpacesSetting from "@/ee/personal-space/components/personal-spaces-setting.tsx";
import AllowPublicSpaces from "@/features/workspace/components/settings/components/allow-public-spaces.tsx";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import useUserRole from "@/hooks/use-user-role.tsx";

export default function WorkspaceSettings() {
  const { t } = useTranslation();
  const { isAdmin, isOwner } = useUserRole();

  return (
    <>
      <DocumentTitle title="Workspace Settings" />
      <SettingsTitle title={t("General")} />
      <WorkspaceIcon />
      <WorkspaceNameForm />

      {isAdmin && (
        <>
          <Divider my="lg" />
          <AllowMemberTemplates />

          <Divider my="lg" />
          <PersonalSpacesSetting />

          {isBetaPublicSpaces() && (
            <>
              <Divider my="lg" />
              <AllowPublicSpaces />
            </>
          )}

          {isCloud() && (
            <>
              <Divider my="lg" />
              <ManageHostname />
            </>
          )}

          <Divider my="lg" />
          <WorkspaceDefaultLanguage />

          <Divider my="lg" />
          <WorkspaceDefaultPageEditMode />

          <Title order={2} size="h5" mt="xl">
            {t("Analytics")}
          </Title>
          <Divider my="md" />
          <DisableAnalytics />

          <Divider my="lg" />
          <PageAnalyticsAccess />

          {isOwner && (
            <>
              <Divider my="lg" />
              <AnalyticsRetention />
            </>
          )}
        </>
      )}
    </>
  );
}
