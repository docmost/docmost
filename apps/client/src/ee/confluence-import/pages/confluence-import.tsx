import { useTranslation } from "react-i18next";
import { Button, Divider, Title, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import SettingsTitle from "@/components/settings/settings-title";
import { DocumentTitle } from "@/components/ui/document-title";
import { SettingsRow } from "@/components/ui/settings-row";
import ConfluenceImportModal from "@/ee/confluence-import/components/confluence-import-modal";
import ConfluenceImportHistory from "@/ee/confluence-import/components/confluence-import-history";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";

export default function ConfluenceImportPage() {
  const { t } = useTranslation();
  const [opened, { open, close }] = useDisclosure(false);
  const hasConfluenceImport = useHasFeature(Feature.CONFLUENCE_API_IMPORT);
  const upgradeLabel = useUpgradeLabel();

  return (
    <>
      <DocumentTitle title={t("Import from Confluence")} />
      <SettingsTitle title={t("Import from Confluence")} />

      <SettingsRow
        label={t("Confluence API import")}
        description={t(
          "Import spaces from Confluence Cloud, Data Center or Server.",
        )}
      >
        <Tooltip label={upgradeLabel} disabled={hasConfluenceImport} withArrow>
          <Button onClick={open} disabled={!hasConfluenceImport}>
            {t("Start import")}
          </Button>
        </Tooltip>
      </SettingsRow>

      <Divider my="lg" />
      <Title order={2} size="h4" mb="md">
        {t("Import history")}
      </Title>
      <ConfluenceImportHistory />

      <ConfluenceImportModal opened={opened} onClose={close} />
    </>
  );
}
