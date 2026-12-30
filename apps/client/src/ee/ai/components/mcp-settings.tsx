import {
  Anchor,
  Divider,
  Group,
  Text,
  Switch,
  TextInput,
  ActionIcon,
  Tooltip,
  Stack,
} from "@mantine/core";
import { useAtomValue } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { Trans, useTranslation } from "react-i18next";
import { useUpdateMcpSettingsMutation } from "@/ee/ai/queries/ai-query";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeAlert } from "@/ee/components/upgrade-alert";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { getAppUrl } from "@/lib/config.ts";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { CopyButton } from "@/components/common/copy-button.tsx";
import { SettingsRow } from "@/components/ui/settings-row";
import McpToolSettings from "./mcp-tool-settings";

export default function McpSettings() {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const save = useUpdateMcpSettingsMutation();
  const checked = workspace?.settings?.ai?.mcp === true;
  const hasAccess = useHasFeature(Feature.MCP);
  const upgradeLabel = useUpgradeLabel();

  const mcpUrl = `${getAppUrl()}/mcp`;

  return (
    <Stack gap="lg">
      {!hasAccess && (
        <UpgradeAlert
          message={t("MCP is available in the Docmost paid editions.")}
        />
      )}

      <SettingsRow
        label={t("Model Context Protocol (MCP)")}
        description={
          <>
            {t(
              "Enable the MCP server to allow AI assistants and tools to interact with your workspace content.",
            )}{" "}
            <Trans
              i18nKey="View the <anchor>MCP documentation</anchor>."
              components={{
                anchor: <Anchor href="https://docmost.com/docs/user-guide/mcp" target="_blank" inherit />,
              }}
            />
          </>
        }
      >
        <Tooltip label={upgradeLabel} disabled={hasAccess} refProp="rootRef">
          <Switch
            aria-label={t("Model Context Protocol (MCP)")}
            checked={checked}
            onChange={(event) =>
              save.mutate({ mcpEnabled: event.currentTarget.checked })
            }
            disabled={!hasAccess || save.isPending}
          />
        </Tooltip>
      </SettingsRow>

      {checked && (
        <div>
          <Text size="sm" fw={500} mb={4}>
            {t("MCP Server URL")}
          </Text>
          <Group gap="xs">
            <TextInput
              value={mcpUrl}
              readOnly
              style={{ flex: 1 }}
              aria-label={t("MCP Server URL")}
            />
            <CopyButton value={mcpUrl} timeout={2000}>
              {({ copied, copy }) => (
                <Tooltip
                  label={copied ? t("Copied") : t("Copy")}
                  withArrow
                  position="right"
                >
                  <ActionIcon
                    color={copied ? "teal" : "gray"}
                    variant="subtle"
                    onClick={copy}
                    aria-label={copied ? t("Copied") : t("Copy")}
                  >
                    {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>
          </Group>
          <Text size="sm" c="dimmed" mt="xs">
            {t("Connect AI assistants with your Docmost account via OAuth.")}
          </Text>

          <Divider my="lg" />
          <McpEnforceOauthSetting />
          {hasAccess && (
            <>
              <Divider my="lg" />
              <McpToolSettings />
            </>
          )}
        </div>
      )}
    </Stack>
  );
}

function McpEnforceOauthSetting() {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const save = useUpdateMcpSettingsMutation();
  const hasAccess = useHasFeature(Feature.MCP_CONTROLS);
  const upgradeLabel = useUpgradeLabel();

  return (
    <SettingsRow
      label={
        <>
          {t("Enforce OAuth")}
          {!hasAccess && <UpgradeBadge />}
        </>
      }
      description={t(
        "AI assistants must connect with a Docmost account via OAuth. API keys cannot be used with the MCP server.",
      )}
    >
      <Tooltip label={upgradeLabel} disabled={hasAccess} refProp="rootRef">
        <Switch
          checked={workspace?.settings?.ai?.enforceMcpOauth === true}
          onChange={(event) =>
            save.mutate({ enforceMcpOauth: event.currentTarget.checked })
          }
          disabled={!hasAccess || save.isPending}
          aria-label={t("Toggle enforce OAuth for MCP")}
        />
      </Tooltip>
    </SettingsRow>
  );
}
