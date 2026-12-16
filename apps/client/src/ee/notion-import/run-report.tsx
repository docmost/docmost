import { Fragment, useEffect, useRef, useState } from "react";
import {
  Accordion, Alert, Anchor, Button, Group, Select, Skeleton, Stack, Table, Tabs, Text, Title,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { IconAlertTriangle, IconChecklist, IconDownload, IconFileSearch, IconListDetails, IconUsers } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { saveAs } from "file-saver";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { StatusPill } from "@/components/ui/status-pill";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import { getApiErrorMessage } from "@/lib/api-error";
import { getSpaceUrl } from "@/lib/config";
import type { DocmostStatusColor } from "@/theme/tokens";
import { acknowledge, downloadReport, getSnapshot, listIssues, listItems, listPeople, resolveConflict } from "./notion-import.service";
import { useRunPage } from "./notion-queries";
import { accountLabel, sourceIdentityTypeLabel, stageLabel } from "./notion-plan";
import type { ImportItem, RunActions, RunInfo } from "./notion-import.types";

type Props = { run: RunInfo; actions: RunActions; licensed: boolean };

const reportColors: Record<string, DocmostStatusColor> = {
  error: "red", warning: "yellow", info: "blue", conflict: "red",
  done: "green", verified: "green", matched: "green", provisioned: "green",
  skeleton: "blue", body: "blue", relation_schema: "blue", relation_links: "blue",
};

const reportLoadingRows = [75, 52, 64].map((width) => (
  <Table.Tr key={width}>
    <Table.Td>
      <Skeleton height={12} w={width + "%"} mb={6} />
      <Skeleton height={9} w="40%" />
    </Table.Td>
    <Table.Td><Skeleton height={16} w={74} /></Table.Td>
  </Table.Tr>
));

function Issues({ run, actions, licensed }: Props) {
  const { t } = useTranslation();
  const page = useRunPage(run, "issues", listIssues);
  const canAcknowledge = licensed && ["awaiting_review", "needs_attention"].includes(run.status);

  return (
    <Stack gap="sm">
      {page.query.isLoading && (
        <Stack gap="md" role="status" aria-busy="true" aria-label={t("Loading…")}>
          {[76, 59, 68].map((width) => <Skeleton key={width} h={36} w={width + "%"} />)}
        </Stack>
      )}
      {page.query.isError && <Alert color="red">{t("Could not load issues.")}</Alert>}
      {page.query.data?.items.length === 0 && (
        <EmptyState compact icon={IconChecklist} title={t("No issues recorded.")} />
      )}
      {Boolean(page.query.data?.items.length) && (
        <Accordion multiple keepMounted={false} order={3}>
          {page.query.data.items.map((issue) => (
            <Accordion.Item key={issue.id} value={issue.id}>
              <Accordion.Control>
                <Group component="span" gap="xs" wrap="nowrap" align="flex-start">
                  <Text component="span" size="sm" fw={500} flex={1} miw={0} style={{ overflowWrap: "anywhere" }}>
                    {issue.detail}
                  </Text>
                  <StatusPill color={reportColors[issue.severity] ?? "neutral"}>{t(stageLabel(issue.severity))}</StatusPill>
                </Group>
                <Text component="span" display="block" size="xs" c="dimmed" mt={2}>
                  {[t(stageLabel(issue.phase)), run.rootTitles?.[issue.sourceId], issue.acknowledgedAt && t("Acknowledged")].filter(Boolean).join(" · ")}
                </Text>
              </Accordion.Control>
              <Accordion.Panel>
                <Stack gap="xs">
                  <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                    {t("Issue code")} · {issue.code}
                  </Text>
                  {issue.sourceId && (
                    <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                      {t("Source ID")} · {issue.sourceId}
                    </Text>
                  )}
                  {!issue.acknowledgedAt && canAcknowledge && (
                    <Group>
                      <Button size="compact-sm" variant="default" disabled={actions.busy} onClick={() => modals.openConfirmModal({
                        title: t("Acknowledge issue"),
                        children: (
                          <Stack gap="xs">
                            <Text size="sm">{issue.detail}</Text>
                            <Text size="sm">{t("Record that you reviewed this limitation. Acknowledging an issue does not recover missing content.")}</Text>
                          </Stack>
                        ),
                        labels: { confirm: t("Acknowledge"), cancel: t("Cancel") },
                        onConfirm: () => void actions.execute(() => acknowledge(run.id, issue.id)),
                      })}>{t("Acknowledge")}</Button>
                    </Group>
                  )}
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      )}
      {page.pagination}
    </Stack>
  );
}

function Inventory({ run, actions, licensed, conflicts = false }: Props & { conflicts?: boolean }) {
  const { t } = useTranslation();
  const [type, setType] = useState("source-items");
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const page = useRunPage(run, "items", listItems, conflicts ? { stage: "conflict" } : {
    type: type === "source-items" ? undefined : type, query,
  });
  const [snapshot, setSnapshot] = useState("");
  const [error, setError] = useState("");
  const types = new Set(["space", "page", "database", "data_source", "view", "group", "action",
    ...(run.counts || []).map((count) => count.sourceType)]);
  types.delete("user");
  const spaces = new Map(run.plan?.spaces.map((space) => [space.id, space]));
  const groupNames = new Map(run.plan?.groups.map((group) => [group.id, group.name]));
  const canResolve = licensed && ["paused", "needs_attention"].includes(run.status);

  function pageTarget(id: string, targetType?: "row_container") {
    const name = run.rootTitles?.[id] || id;
    return targetType === "row_container" ? t("Row pages for {{name}}", { name }) : name;
  }

  function actionName(op: ImportItem["permissionAction"]) {
    if (!op) return;
    if (op.type === "restrict") return t("Restrict {{name}}", { name: pageTarget(op.pageId, op.targetType) });
    if (op.type === "membership") return t("Add {{person}} to {{group}}", {
      person: run.userLabels?.[op.userId] || op.userId, group: groupNames.get(op.groupId) || op.groupId,
    });
    const subject = op.userId ? run.userLabels?.[op.userId] || op.userId : groupNames.get(op.groupId) || op.groupId;
    return t("{{subject}} · {{role}} · {{target}}", {
      subject, role: t(stageLabel(op.role)),
      target: op.type === "spaceGrant" ? spaces.get(op.target)?.name || op.target : pageTarget(op.target, op.targetType),
    });
  }

  async function download(item: ImportItem) {
    setSnapshot(item.id);
    setError("");
    try {
      const data = await getSnapshot(run.id, item.id);
      saveAs(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "notion-source-" + item.id + ".json");
    } catch (err) {
      setError(getApiErrorMessage(err, t("Could not download the retained source.")));
    } finally {
      setSnapshot("");
    }
  }

  function resolve(item: ImportItem, decision: "replace" | "skip") {
    const label = decision === "replace" ? t("Apply pending import") : t("Keep local version");
    modals.openConfirmModal({
      title: label,
      children: (
        <Stack gap="xs">
          <Text size="sm" fw={500}>{item.title || item.sourceId}</Text>
          <Text size="sm">{decision === "replace"
            ? t("Apply the unfinished import step when the migration resumes? It can overwrite local edits to the document body or Base data.")
            : t("Keep the local item and skip its remaining import work?")}</Text>
        </Stack>
      ),
      labels: { confirm: label, cancel: t("Cancel") },
      confirmProps: decision === "replace" ? { color: "red" } : {},
      onConfirm: () => void actions.execute(() => resolveConflict(run.id, item.id, decision)),
    });
  }

  return (
    <Stack gap="md" miw={0}>
      {!conflicts && (
        <Group gap="sm">
          <SearchInput flex="1 1 12rem" miw={0} aria-label={t("Search inventory")} placeholder={t("Search inventory")}
            value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
          <Select<string> w={{ base: "100%", xs: 248 }} maw="100%" aria-label={t("Type")} value={type} allowDeselect={false}
            onChange={(value) => { if (value !== null) setType(value); }}
            data={[
              { value: "source-items", label: t("Source items and actions") },
              ...Array.from(types, (value) => ({ value, label: t(stageLabel(value)) })),
            ]} />
        </Group>
      )}
      {page.query.isError && <Alert color="red">{t("Could not load the inventory.")}</Alert>}
      {error && <Alert color="red">{error}</Alert>}
      {page.query.data?.items.length === 0 && (
        <EmptyState compact icon={conflicts ? IconAlertTriangle : IconFileSearch}
          title={conflicts ? t("No conflicting items.") : t("No items found.")} />
      )}
      {(page.query.isLoading || Boolean(page.query.data?.items.length)) && (
        <Table.ScrollContainer minWidth={0}>
          <Table aria-label={conflicts ? t("Conflicts") : t("Inventory")} aria-busy={page.query.isLoading}>
            <Table.Thead><Table.Tr><Table.Th>{t("Item")}</Table.Th><Table.Th>{t("Stage")}</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {page.query.isLoading ? reportLoadingRows : page.query.data.items.map((item) => {
                const space = item.sourceType === "space" ? spaces.get(item.sourceId) : undefined;
                const slug = item.sourceType === "space" && item.destinationId && (item.slug || space?.slug);
                const destination = slug ? getSpaceUrl(slug) : item.destinationId && ["page", "database", "data_source"].includes(item.sourceType)
                  ? "/p/" + item.destinationId : undefined;
                const title = actionName(item.permissionAction) || item.title || space?.name || run.rootTitles?.[item.sourceId];
                const typeLabel = t(stageLabel(item.sourceType));
                const itemLabel = title || typeLabel;
                const showResolution = item.stage === "conflict" && canResolve;
                const hasActions = item.keepSnapshot || showResolution;
                return (
                  <Fragment key={item.id}>
                    <Table.Tr className={destination ? rowClasses.row : undefined} style={hasActions ? { borderBottom: 0 } : undefined}>
                      <Table.Td style={{ overflowWrap: "anywhere" }}>
                        {destination ? (
                          <Anchor component={Link} to={destination} size="sm" fw={500} underline="never" c="inherit" className={rowClasses.link}>
                            {itemLabel}
                          </Anchor>
                        ) : <Text size="sm" fw={500}>{itemLabel}</Text>}
                        <Text size="xs" c="dimmed">{title ? typeLabel + " · " : ""}{item.sourceId}</Text>
                      </Table.Td>
                      <Table.Td><StatusPill color={reportColors[item.stage] ?? "neutral"}>{t(stageLabel(item.stage))}</StatusPill></Table.Td>
                    </Table.Tr>
                    {hasActions && (
                      <Table.Tr>
                        <Table.Td colSpan={2} pt={0}>
                          <Group gap="xs" role="group" aria-label={t("Actions for {{name}}", { name: title || item.sourceId })}>
                            {item.keepSnapshot && (
                              <Button variant="default" size="compact-sm" loading={snapshot === item.id} disabled={Boolean(snapshot)}
                                onClick={() => void download(item)}>{t("Download retained source")}</Button>
                            )}
                            {showResolution && <>
                              <Button variant="default" size="compact-sm" disabled={actions.busy}
                                onClick={() => resolve(item, "skip")}>{t("Keep local version")}</Button>
                              <Button variant="subtle" color="red" size="compact-sm" disabled={actions.busy}
                                onClick={() => resolve(item, "replace")}>{t("Apply pending import")}</Button>
                            </>}
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    )}
                  </Fragment>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {page.pagination}
    </Stack>
  );
}

function ReportPeople({ run }: { run: RunInfo }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const page = useRunPage(run, "people", listPeople, { query });
  const planned = new Map((run.phase === "preflight" ? run.defaultUsers : run.plan?.users)?.map(user => [user.sourceId, user.mode]));

  return (
    <Stack gap="md" miw={0}>
      <Text size="sm" c="dimmed">{t("People without a mapped account have no Docmost byline. Their mentions stay as text.")}</Text>
      <SearchInput aria-label={t("Search people and bots")} placeholder={t("Search people and bots")}
        value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
      {page.query.isError && <Alert color="red">{t("Could not load people and bots.")}</Alert>}
      {page.query.data?.items.length === 0 && <EmptyState compact icon={IconUsers} title={t("No people or bots found.")} />}
      {(page.query.isLoading || Boolean(page.query.data?.items.length)) && (
        <Table.ScrollContainer minWidth={0}>
          <Table aria-label={t("People and bots")} aria-busy={page.query.isLoading}>
            <Table.Thead><Table.Tr><Table.Th>{t("Name")}</Table.Th><Table.Th>{t("Docmost account")}</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {page.query.isLoading ? reportLoadingRows : page.query.data.items.map((person) => (
                <Table.Tr key={person.sourceId}>
                  <Table.Td style={{ overflowWrap: "anywhere" }}>
                    <Text size="sm" fw={500}>{person.name}</Text>
                    <Text size="xs" c="dimmed">{t(sourceIdentityTypeLabel(person.userType))} · {person.email || person.sourceId}</Text>
                  </Table.Td>
                  <Table.Td>
                    <StatusPill color={person.destinationId || person.provisioned ? "green" : "neutral"}>
                      {person.provisioned ? t("Member created") : person.destinationId ? t("Matched account") : t(accountLabel(planned.get(person.sourceId)))}
                    </StatusPill>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {page.pagination}
    </Stack>
  );
}

export function RunReport({ headingVisible = true, ...props }: Props & { headingVisible?: boolean }) {
  const { t } = useTranslation();
  const { run } = props;
  const [tab, setTab] = useState("issues");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);

  async function download() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setDownloading(true);
    setError("");
    try {
      await downloadReport(run.id, controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message === "stale-report"
        ? t("The inventory changed during download. Download the current report again.")
        : getApiErrorMessage(err, t("Could not download the migration report.")));
    } finally {
      task.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  const issueCount = (run.issues || []).reduce((sum, group) => sum + group.count, 0);
  const conflicts = (run.counts || []).filter((group) => group.stage === "conflict").reduce((sum, group) => sum + group.count, 0);

  return (
    <Stack gap="md" miw={0}>
      <Group justify={headingVisible ? "space-between" : "flex-end"}>
        {headingVisible && <Title order={2} size="h4">{t("Migration report")}</Title>}
        <Button variant="default" size="compact-sm" leftSection={<IconDownload size={16} />} loading={downloading} onClick={download}>
          {t("Download report")}
        </Button>
      </Group>
      {error && <Alert color="red">{error}</Alert>}
      {conflicts > 0 && <Alert color="yellow">{t("Resolve {{count}} locally changed items before resuming.", { count: conflicts })}</Alert>}
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List aria-label={t("Migration report")}>
          <Tabs.Tab value="issues">{t("Issues")} ({issueCount})</Tabs.Tab>
          <Tabs.Tab value="inventory">{t("Inventory")}</Tabs.Tab>
          <Tabs.Tab value="people">{t("People and bots")}</Tabs.Tab>
          <Tabs.Tab value="counts">{t("Progress")}</Tabs.Tab>
          {(conflicts > 0 || tab === "conflicts") && <Tabs.Tab value="conflicts">{t("Conflicts")} ({conflicts})</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panel value="issues" pt="md"><Issues {...props} /></Tabs.Panel>
        <Tabs.Panel value="inventory" pt="md"><Inventory {...props} /></Tabs.Panel>
        <Tabs.Panel value="people" pt="md"><ReportPeople run={run} /></Tabs.Panel>
        <Tabs.Panel value="conflicts" pt="md"><Inventory {...props} conflicts /></Tabs.Panel>
        <Tabs.Panel value="counts" pt="md">
          {run.counts?.length ? (
            <Table.ScrollContainer minWidth={0}>
              <Table aria-label={t("Progress")}>
                <Table.Thead><Table.Tr>
                  <Table.Th>{t("Type")}</Table.Th><Table.Th>{t("Stage")}</Table.Th><Table.Th ta="right">{t("Count")}</Table.Th>
                </Table.Tr></Table.Thead>
                <Table.Tbody>
                  {run.counts.map((count) => (
                    <Table.Tr key={count.sourceType + "/" + count.stage}>
                      <Table.Td><Text size="sm" fw={500}>{t(stageLabel(count.sourceType))}</Text></Table.Td>
                      <Table.Td><StatusPill color={reportColors[count.stage] ?? "neutral"}>{t(stageLabel(count.stage))}</StatusPill></Table.Td>
                      <Table.Td ta="right" c="var(--dds-text-secondary)">{count.count}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          ) : <EmptyState compact icon={IconListDetails} title={t("No inventory recorded yet.")} />}
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
