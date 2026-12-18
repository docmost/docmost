import { Text, Alert, Stack, Anchor } from "@mantine/core";
import { modals } from "@mantine/modals";
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";
import { useCallback } from "react";
import { getAppName, isBetaHtmlBlocks, isCloud } from "@/lib/config";
import SettingsTitle from "@/components/settings/settings-title";
import IntegrationRow from "../components/integration-row";
import IntegrationListSkeleton from "../components/integration-list-skeleton";
import {
  useAvailableIntegrations,
  useInstalledIntegrations,
  useUninstallIntegration,
} from "../queries/integration-query";
import { getOAuthInstallUrl } from "../services/integration-service";
import { notifications } from "@mantine/notifications";
import useUserRole from "@/hooks/use-user-role";
import HtmlBlockIntegrationRow from "@/ee/html-block/components/html-block-integration-row";

export default function Integrations() {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const { data: available, isLoading: loadingAvailable } =
    useAvailableIntegrations();
  const { data: installed, isLoading: loadingInstalled } =
    useInstalledIntegrations();
  const uninstallMutation = useUninstallIntegration();

  const handleInstall = useCallback(
    async (type: string) => {
      try {
        const { authorizationUrl } = await getOAuthInstallUrl({ type });
        window.location.href = authorizationUrl;
      } catch (err: any) {
        notifications.show({
          message:
            err?.response?.data?.message ?? t("Failed to start installation"),
          color: "red",
        });
      }
    },
    [t],
  );

  const handleUninstall = useCallback(
    (integrationId: string) => {
      const installation = installed?.find((i) => i.id === integrationId);
      const name =
        available?.find((d) => d.type === installation?.type)?.name ??
        installation?.type ??
        "";
      modals.openConfirmModal({
        title: t("Uninstall {{name}}", { name }),
        centered: true,
        children: (
          <Text size="sm">
            {t(
              "This disables the {{name}} integration for the entire workspace. Members' connections are removed and links are not enriched.",
              { name },
            )}
          </Text>
        ),
        labels: { confirm: t("Uninstall"), cancel: t("Cancel") },
        confirmProps: { color: "red" },
        onConfirm: () => uninstallMutation.mutate({ integrationId }),
      });
    },
    [uninstallMutation, installed, available, t],
  );

  const isLoading = loadingAvailable || loadingInstalled;
  const error = new URLSearchParams(window.location.search).get("error");

  return (
    <>
      <Helmet>
        <title>
          {t("Integrations")} - {getAppName()}
        </title>
      </Helmet>

      <SettingsTitle title={t("Integrations")} />

      <Text size="sm" c="dimmed" mb="md">
        {t("Manage workspace integrations.")}
        {!isCloud() && (
          <>
            {" "}
            <Anchor
              href="https://docmost.com/docs/self-hosting/integrations"
              target="_blank"
              rel="noopener noreferrer"
              size="sm"
            >
              {t("Setup guide")}
            </Anchor>
          </>
        )}
      </Text>

      {error === "oauth_failed" && (
        <Alert color="red" mb="md">
          {t("OAuth connection failed. Please try again.")}
        </Alert>
      )}

      {error === "tenant_in_use" && (
        <Alert color="red" mb="md">
          {t(
            "This Slack workspace is already connected to another Docmost workspace. Disconnect it there first, or install Docmost into a different Slack workspace.",
          )}
        </Alert>
      )}

      {isLoading ? (
        <IntegrationListSkeleton />
      ) : !isAdmin && !available?.length ? (
        <Text c="dimmed" size="sm">
          {t("No integrations available.")}
        </Text>
      ) : (
        <Stack gap={0}>
          {available?.map((def) => {
            const installation = installed?.find((i) => i.type === def.type);
            return (
              <IntegrationRow
                key={def.type}
                definition={def}
                installation={installation}
                onInstall={handleInstall}
                onUninstall={handleUninstall}
              />
            );
          })}
          {isAdmin && isBetaHtmlBlocks() && <HtmlBlockIntegrationRow />}
        </Stack>
      )}
    </>
  );
}
