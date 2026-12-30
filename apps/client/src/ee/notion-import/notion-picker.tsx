import { useState } from "react";
import { Accordion, ActionIcon, Alert, Checkbox, Group, Loader, Stack, Table, Text } from "@mantine/core";
import { IconExternalLink, IconRefresh, IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import type { RunInfo, SearchRoot } from "./notion-import.types";
import { stageLabel } from "./notion-plan";
import { useTeamspacePreview } from "./notion-queries";

type Selection = {
  selected: Set<string>;
  select: (items: SearchRoot[], checked: boolean) => void;
};

export function TeamspacePicker({ run, active, selected, select }: Selection & { run: RunInfo; active: boolean }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("");
  const { data, isFetching, isError, refresh } = useTeamspacePreview(run, active);
  if (!isError && data?.status !== "ready" && data?.status !== "failed") {
    return (
      <Group gap="sm" role="status" wrap="nowrap">
        <Loader size="sm" />
        <Text size="sm" c="dimmed">
          {data?.status === "reporting"
            ? t("Matching shared pages and databases with Notion’s teamspace report…")
            : t("Scanning Notion for shared pages and databases… Found {{total}} so far.", { total: data?.count ?? 0 })}
        </Text>
      </Group>
    );
  }

  const report = !isError && data?.status === "ready" ? data : null;
  const selectedTeams = report?.teams.filter((team) => team.roots.some((root) => selected.has(root.id))).length;
  const searchable = report?.teams.length > 5;
  const term = searchable ? filter.trim().toLowerCase() : "";
  const teams = report?.teams.filter((team) => team.name.toLowerCase().includes(term)) ?? [];
  return (
    <Stack gap="sm">
      <Group wrap="nowrap" gap="xs" align="flex-start">
        <Stack gap={4} flex={1}>
          {report?.teams.length > 0 && (
            <Text size="sm" fw={500}>
              {t("Teamspaces with selected content ({{selected}} of {{total}})", { selected: selectedTeams, total: report.teams.length })}
            </Text>
          )}
          <Text size="sm" c="dimmed">
            {t("Counts include shared top-level pages and databases matched to the past year of Notion activity. Teamspaces with the same name appear together.")}
          </Text>
        </Stack>
        <ActionIcon variant="subtle" color="gray" aria-label={t("Refresh teamspaces")} loading={isFetching}
          onClick={() => { setFilter(""); void refresh(); }}>
          <IconRefresh size={16} />
        </ActionIcon>
      </Group>
      {!report ? (
        <Alert color="yellow">
          {t("Couldn’t load teamspaces. Check the admin token and content analytics permission, or select pages and databases directly.")}
        </Alert>
      ) : !report.teams.length ? (
        <EmptyState compact icon={IconSearch} title={t("No matching teamspaces")}
          description={t("Choose pages and databases directly or check what’s shared with your Notion connection.")} />
      ) : (
        <>
          {(report.unmatched > 0 || report.incomplete) && (
            <Alert color="yellow">
              {report.unmatched > 0
                ? t("Some items couldn’t be matched ({{total}}). Choose them under Pages and databases.", { total: report.unmatched })
                : t("Notion returned an incomplete report. Check Pages and databases for missing content.")}
            </Alert>
          )}
          {searchable && (
            <SearchInput aria-label={t("Search teamspaces")} placeholder={t("Search teamspaces")}
              value={filter} onChange={(event) => setFilter(event.currentTarget.value)} />
          )}
          {!teams.length && <EmptyState compact icon={IconSearch} title={t("No results found")} />}
          <Accordion keepMounted={false} order={3} mah={480} style={{ overflowY: "auto" }}>
            {teams.map(({ name, roots }) => {
              const count = roots.filter((root) => selected.has(root.id)).length;
              return (
                <Accordion.Item key={name} value={roots[0].id}>
                  <Group gap="sm" wrap="nowrap" pl="xs">
                    <Checkbox aria-label={name} checked={count === roots.length}
                      indeterminate={count > 0 && count < roots.length}
                      onChange={(event) => select(roots, event.currentTarget.checked)} />
                    <Accordion.Control aria-label={t("Show content in {{name}}", { name })} pl={0}>
                      <Group component="span" justify="space-between" gap="xs" pr="xs">
                        <Text component="span" size="sm" fw={500} style={{ overflowWrap: "anywhere" }}>{name}</Text>
                        <Text component="span" size="sm" c="dimmed">
                          {t("{{selected}} of {{total}} selected", { selected: count, total: roots.length })}
                        </Text>
                      </Group>
                    </Accordion.Control>
                  </Group>
                  <Accordion.Panel>
                    <RootTable items={roots} heading={name} selected={selected} select={select} grouped />
                  </Accordion.Panel>
                </Accordion.Item>
              );
            })}
          </Accordion>
        </>
      )}
    </Stack>
  );
}

export function RootTable({ items, selected, select, heading, loading = false, grouped = false }: Selection & {
  items: SearchRoot[];
  heading: string;
  loading?: boolean;
  grouped?: boolean;
}) {
  const { t } = useTranslation();
  const selectedCount = items.filter((item) => selected.has(item.id)).length;
  return (
    <Table.ScrollContainer minWidth={0} maxHeight={360}>
      <Table stickyHeader aria-label={heading} aria-busy={loading} horizontalSpacing="xs">
        {!grouped && <Table.Thead>
          <Table.Tr>
            <Table.Th>
              <Checkbox
                label={t("Select all shown")}
                checked={selectedCount === items.length}
                indeterminate={selectedCount > 0 && selectedCount < items.length}
                onChange={(event) => select(items, event.currentTarget.checked)}
              />
            </Table.Th>
            <Table.Th>{t("Type")}</Table.Th>
            <Table.Th aria-label={t("Link")} />
          </Table.Tr>
        </Table.Thead>}
        <Table.Tbody>
          {items.map((item) => (
            <Table.Tr key={item.id}>
              <Table.Td style={{ overflowWrap: "anywhere" }}>
                <Checkbox
                  checked={selected.has(item.id)}
                  label={item.title || t("Untitled")}
                  onChange={(event) => select([item], event.currentTarget.checked)}
                />
              </Table.Td>
              <Table.Td w={1} style={{ whiteSpace: "nowrap" }}>
                <Text size="sm" c="dimmed">{t(stageLabel(item.type))}</Text>
              </Table.Td>
              <Table.Td w={1} px="xs">
                <ActionIcon
                  component="a"
                  size="sm"
                  variant="subtle"
                  color="gray"
                  href={"https://www.notion.so/" + item.id.replace(/-/g, "")}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("Open {{name}} in Notion", { name: item.title || t("Untitled") })}
                >
                  <IconExternalLink size={16} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
