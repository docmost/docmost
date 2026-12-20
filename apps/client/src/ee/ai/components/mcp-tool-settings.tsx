import {
  ActionIcon,
  Button,
  Checkbox,
  Collapse,
  Group,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/ui/settings-row";
import { useUpdateMcpSettingsMutation } from "@/ee/ai/queries/ai-query";
import { getMcpTools } from "@/ee/ai/services/ai-service";
import type { McpTool } from "@/ee/ai/types/ai.types";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { getApiErrorMessage } from "@/lib/api-error";
import classes from "./mcp-tool-settings.module.css";

export default function McpToolSettings() {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const save = useUpdateMcpSettingsMutation();
  const canEdit = useHasFeature(Feature.MCP_CONTROLS);
  const {
    data: tools = [],
    isFetched,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["mcp-tools"],
    queryFn: getMcpTools,
  });
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const saved = new Set(
    workspace?.settings?.ai?.mcpTools ??
      tools.filter((tool) => tool.defaultEnabled).map((tool) => tool.name),
  );
  const selected = new Set<string>();
  const groups: Record<string, McpTool[]> = {};
  for (const tool of tools) {
    const enabled = canEdit ? changes[tool.name] : undefined;
    if (enabled ?? saved.has(tool.name)) selected.add(tool.name);
    (groups[tool.group] ??= []).push(tool);
  }

  const handleChange = (items: McpTool[], checked: boolean) => {
    const next = { ...changes };
    for (const { name } of items) {
      if (checked === saved.has(name)) delete next[name];
      else next[name] = checked;
    }
    setChanges(next);
  };

  const confirmSave = () => {
    const restricting = Object.values(changes).includes(false);
    modals.openConfirmModal({
      title: t("Update MCP tools"),
      children: (
        <Text size="sm">
          {t(
            "Are you sure you want to update MCP tools for everyone in this workspace?",
          )}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Confirm"), cancel: t("Cancel") },
      confirmProps: restricting ? { color: "red" } : {},
      onConfirm: () =>
        save.mutate(
          { mcpToolChanges: changes },
          { onSuccess: () => setChanges({}) },
        ),
    });
  };

  const selection = {
    selected,
    onChange: handleChange,
    disabled: !canEdit || save.isPending,
  };

  return (
    <Stack gap="xs">
      <SettingsRow
        label={
          <>
            <Text component="h2" size="sm" fw={500}>
              {t("Tools")}
            </Text>
            {!canEdit && <UpgradeBadge />}
          </>
        }
        description={t(
          "Choose which tools AI assistants can use in this workspace.",
        )}
      />
      {!isFetched ? (
        <Stack
          role="status"
          aria-busy
          aria-label={t("Loading MCP tools")}
          gap="xs"
        >
          <Skeleton width="25%" h={20} my={6} />
          <Skeleton h={40} />
          <Skeleton h={40} />
        </Stack>
      ) : !tools.length ? (
        <Group role="alert" justify="space-between">
          <Text c="red" size="sm">
            {getApiErrorMessage(error, t("Failed to load MCP tools"))}
          </Text>
          <Button
            variant="default"
            size="xs"
            loading={isFetching}
            onClick={() => refetch()}
          >
            {t("Try again")}
          </Button>
        </Group>
      ) : (
        <ToolGroup tools={tools} {...selection} />
      )}
      {Object.entries(groups).map(([group, items]) => (
        <ToolGroup key={group} group={group} tools={items} {...selection} />
      ))}
      {canEdit && Object.keys(changes).length > 0 && (
        <Group justify="flex-end" className={classes.actions}>
          <Button
            variant="default"
            onClick={() => setChanges({})}
            disabled={save.isPending}
          >
            {t("Discard")}
          </Button>
          <Button onClick={confirmSave} loading={save.isPending}>
            {t("Save")}
          </Button>
        </Group>
      )}
    </Stack>
  );
}

interface ToolGroupProps {
  group?: string;
  tools: McpTool[];
  selected: Set<string>;
  disabled: boolean;
  onChange: (tools: McpTool[], checked: boolean) => void;
}

function ToolGroup({
  group,
  tools,
  selected,
  onChange,
  disabled,
}: ToolGroupProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const label = group ? t(group) : t("All tools");
  const count = tools.filter(({ name }) => selected.has(name)).length;

  return (
    <div>
      <Group
        className={group ? classes.group : undefined}
        px="xs"
        py={6}
        gap={6}
        wrap="nowrap"
      >
        {group && (
          <ActionIcon
            aria-label={
              expanded
                ? t("Collapse {{name}}", { name: label })
                : t("Expand {{name}}", { name: label })
            }
            aria-expanded={expanded}
            aria-controls={id}
            variant="subtle"
            color="gray"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? (
              <IconChevronDown size={16} />
            ) : (
              <IconChevronRight size={16} />
            )}
          </ActionIcon>
        )}
        <Checkbox
          classNames={{ label: classes.label }}
          label={label}
          disabled={disabled}
          checked={count === tools.length}
          indeterminate={count > 0 && count < tools.length}
          onChange={(event) => onChange(tools, event.currentTarget.checked)}
        />
        <Text size="xs" c="dimmed" ms="auto" style={{ flexShrink: 0 }}>
          {t("{{selected}}/{{count}} tools", {
            selected: count,
            count: tools.length,
          })}
        </Text>
      </Group>
      {group && (
        <Collapse expanded={expanded} id={id} keepMounted={false}>
          <Stack className={classes.tools} gap="sm" py="sm">
            {tools.map((tool) => (
              <Checkbox
                key={tool.name}
                classNames={{ label: classes.label }}
                label={tool.name}
                disabled={disabled}
                description={t(tool.description)}
                checked={selected.has(tool.name)}
                onChange={(event) =>
                  onChange([tool], event.currentTarget.checked)
                }
              />
            ))}
          </Stack>
        </Collapse>
      )}
    </div>
  );
}
