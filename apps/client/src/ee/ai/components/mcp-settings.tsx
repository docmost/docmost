import {
  Anchor,
  Divider,
  Group,
  List,
  Text,
  Switch,
  TextInput,
  ActionIcon,
  Tooltip,
  Stack,
} from "@mantine/core";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import React, { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";
import { notifications } from "@mantine/notifications";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeAlert } from "@/ee/components/upgrade-alert";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { getAppUrl } from "@/lib/config.ts";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { CopyButton } from "@/components/common/copy-button.tsx";
import { SettingsRow } from "@/components/ui/settings-row";

export default function McpSettings() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(workspace?.settings?.ai?.mcp);
  const hasAccess = useHasFeature(Feature.MCP);
  const upgradeLabel = useUpgradeLabel();

  const mcpUrl = `${getAppUrl()}/mcp`;

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    try {
      const updatedWorkspace = await updateWorkspace({ mcpEnabled: value });
      setChecked(value);
      setWorkspace(updatedWorkspace);
      notifications.show({ message: t("Updated successfully") });
    } catch (err) {
      notifications.show({
        message: err?.response?.data?.message,
        color: "red",
      });
    }
  };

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
            defaultChecked={checked}
            onChange={handleChange}
            disabled={!hasAccess}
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
          <Divider my="lg" />

          <div>
            <Text size="sm" fw={500} mb={4}>
              {t("Supported tools")}
            </Text>
            <List size="sm" spacing={2}>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  search_pages, get_page, create_page, update_page
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  list_pages, list_child_pages, duplicate_page
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  copy_page_to_space, move_page, move_page_to_space
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  get_space, list_spaces, create_space, update_space
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  get_comments, create_comment, update_comment
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  list_templates, get_template
                </Text>
              </List.Item>
              <List.Item>
                <Text size="sm" c="dimmed" span>
                  search_attachments, list_workspace_members, get_current_user
                </Text>
              </List.Item>
            </List>
          </div>
        </div>
      )}
    </Stack>
  );
}

function McpEnforceOauthSetting() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [checked, setChecked] = useState(workspace?.settings?.ai?.enforceMcpOauth);
  const hasAccess = useHasFeature(Feature.MCP_CONTROLS);
  const upgradeLabel = useUpgradeLabel();

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    try {
      const updatedWorkspace = await updateWorkspace({ enforceMcpOauth: value });
      setChecked(value);
      setWorkspace(updatedWorkspace);
      notifications.show({ message: t("Updated successfully") });
    } catch (err) {
      notifications.show({
        message: err?.response?.data?.message,
        color: "red",
      });
    }
  };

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
          defaultChecked={checked}
          onChange={handleChange}
          disabled={!hasAccess}
          aria-label={t("Toggle enforce OAuth for MCP")}
        />
      </Tooltip>
    </SettingsRow>
  );
}
