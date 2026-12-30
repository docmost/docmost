import { useState } from "react";
import {
  Accordion,
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import {
  IconAlertCircle,
  IconArrowLeft,
  IconBan,
  IconDatabaseImport,
  IconDots,
  IconKey,
  IconKeyOff,
  IconSearch,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import SettingsTitle from "@/components/settings/settings-title";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import { DocumentTitle } from "@/components/ui/document-title";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill, type StatusPillProps } from "@/components/ui/status-pill";
import Paginate from "@/components/common/paginate";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import useUserRole from "@/hooks/use-user-role";
import { currentUserAtom, userAtom } from "@/features/user/atoms/current-user-atom";
import { getApiErrorMessage } from "@/lib/api-error";
import { getSpaceUrl } from "@/lib/config";
import { formatFullDateTime } from "@/lib/time";
import * as api from "./notion-import.service";
import { runStatuses, type RunActions, type RunInfo, type RunStatus } from "./notion-import.types";
import { finished, stageLabel, statusLabels, working } from "./notion-plan";
import { useMigrationKey, useRunActions, useRunPage } from "./notion-queries";
import { SourceConnection, RootSelection, UnavailableRoots } from "./notion-source";
import { FinalAccess, PlanEditor, PlanSummary } from "./plan-review";
import { RunReport } from "./run-report";

const listPath = "/settings/migrations";
const statusColors: Record<RunStatus, StatusPillProps["color"]> = {
  draft: "neutral",
  discovering: "blue",
  awaiting_review: "yellow",
  queued: "neutral",
  running: "blue",
  paused: "neutral",
  needs_attention: "orange",
  completed: "green",
  failed: "red",
  canceled: "neutral",
};

function MigrationStatus({ status }: { status: RunStatus }) {
  const { t } = useTranslation();
  const label = t(statusLabels[status]);
  return (
    <Group gap={6} wrap="nowrap">
      <StatusPill color={statusColors[status]}>{label}</StatusPill>
      {working(status) && <Loader type="oval" size={14} role="progressbar" aria-label={label} />}
    </Group>
  );
}

function RunList({ licensed }: { licensed: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actions = useRunActions();
  const key = useMigrationKey();
  const [status, setStatus] = useState<RunStatus | "all">("all");
  const [offset, setOffset] = useState(0);
  const list = useQuery({
    queryKey: [...key, "list", status, offset],
    queryFn: () => api.listRuns(offset, status === "all" ? undefined : status),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.items.some((r) => working(r.status)) ? 4000 : false),
  });
  const missing = isAxiosError(list.error) && list.error.response?.status === 404 && !licensed;
  const empty = missing || list.data?.items.length === 0;

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {t("Import pages and databases from Notion into new Docmost spaces.")}
      </Text>
      <Group justify="space-between" gap="sm">
        <Select<RunStatus | "all">
          aria-label={t("Status")}
          size="sm"
          w={{ base: 142, xs: 180 }}
          data={[
            { value: "all", label: t("All statuses") },
            ...runStatuses.map((value) => ({ value, label: t(statusLabels[value]) })),
          ]}
          value={status}
          allowDeselect={false}
          onChange={(value) => {
            if (value && value !== status) {
              setStatus(value);
              setOffset(0);
            }
          }}
        />
        <Button
          disabled={!licensed || actions.busy}
          onClick={async () => {
            const run = await actions.execute(api.createRun);
            if (run) navigate(listPath + "/" + run.id);
          }}
        >
          {t("New migration")}
        </Button>
      </Group>
      {actions.error && (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {actions.error}
        </Alert>
      )}
      {list.isError && !missing && (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {getApiErrorMessage(list.error, t("Could not load migrations."))}
        </Alert>
      )}
      {empty ? (
        <EmptyState
          compact
          icon={status === "all" ? IconDatabaseImport : IconSearch}
          title={status === "all" ? t("No migrations yet") : t("No migrations found.")}
        />
      ) : (
        (list.isLoading || list.data) && (
          <Table aria-label={t("Notion migrations")} aria-busy={list.isLoading} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("Source workspace")}</Table.Th>
                <Table.Th>{t("Status")}</Table.Th>
                <Table.Th visibleFrom="xs">{t("Created")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.isLoading
                ? [0, 1, 2].map((row) => (
                    <Table.Tr key={row}>
                      <Table.Td>
                        <Skeleton h={14} maw={180} />
                      </Table.Td>
                      <Table.Td>
                        <Skeleton h={18} w={72} radius="xl" />
                      </Table.Td>
                      <Table.Td visibleFrom="xs">
                        <Skeleton h={14} maw={110} />
                      </Table.Td>
                    </Table.Tr>
                  ))
                : list.data.items.map((run) => (
                    <Table.Tr key={run.id} className={rowClasses.row}>
                      <Table.Td style={{ overflowWrap: "anywhere" }}>
                        <Anchor
                          component={Link}
                          to={listPath + "/" + run.id}
                          size="sm"
                          fw={500}
                          c="var(--mantine-color-text)"
                          underline="never"
                          className={rowClasses.link}
                        >
                          {run.sourceName || t("Notion migration")}
                        </Anchor>
                        <Text
                          component="time"
                          hiddenFrom="xs"
                          display="block"
                          dateTime={run.createdAt}
                          size="xs"
                          c="dimmed"
                        >
                          {formatFullDateTime(new Date(run.createdAt))}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <MigrationStatus status={run.status} />
                      </Table.Td>
                      <Table.Td visibleFrom="xs">
                        <Text component="time" dateTime={run.createdAt} size="sm" c="dimmed">
                          {formatFullDateTime(new Date(run.createdAt))}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ))}
            </Table.Tbody>
          </Table>
        )
      )}
      <Paginate
        hasPrevPage={offset > 0}
        hasNextPage={Boolean(list.data?.hasMore)}
        onNext={() => setOffset(offset + 20)}
        onPrev={() => setOffset(Math.max(0, offset - 20))}
      />
    </Stack>
  );
}

function CreatedSpaces({ run }: { run: RunInfo }) {
  const { t } = useTranslation();
  const page = useRunPage(run, "items", api.listItems, { type: "space" });
  if (!page.query.data?.items.length) return null;
  return (
    <Stack gap="xs">
      <Title order={2} size="h5">
        {t("Imported spaces")}
      </Title>
      {page.query.data.items.map((item) => {
        const space = run.plan?.spaces.find((s) => s.id === item.sourceId);
        const slug = item.slug || space?.slug;
        return slug && item.destinationId ? (
          <Anchor key={item.id} component={Link} size="sm" w="fit-content" to={getSpaceUrl(slug)}>
            {item.title || space?.name || slug}
          </Anchor>
        ) : null;
      })}
      {page.pagination}
    </Stack>
  );
}

function RunControls({
  run,
  licensed,
  actions,
  canReplace,
  onReplace,
}: {
  run: RunInfo;
  licensed: boolean;
  actions: RunActions;
  canReplace: boolean;
  onReplace: () => void;
}) {
  const { t } = useTranslation();
  const user = useAtomValue(userAtom);
  const active = working(run.status);
  const canResume = ["paused", "failed", "needs_attention"].includes(run.status);
  function resume() {
    const proceed = () => void actions.execute(() => api.changeStatus(run.id, "resume"));
    if (!user?.id || user.id === run.actorId) {
      proceed();
      return;
    }
    modals.openConfirmModal({
      title: t("Take over migration"),
      children: (
        <Text size="sm">
          {t(
            "Taking over gives you admin access to the imported spaces and edit access to their restricted pages. Previous workspace admins can retain this access while they hold their role. Migration-only access is removed from former admins.",
          )}
        </Text>
      ),
      labels: { confirm: t("Resume migration"), cancel: t("Cancel") },
      onConfirm: proceed,
    });
  }
  function confirm(action: "cancel" | "remove-credentials") {
    const label = action === "cancel" ? t("Cancel migration") : t("Remove saved credentials");
    modals.openConfirmModal({
      title: label,
      children: (
        <Text size="sm">
          {action === "cancel"
            ? t(
                "Cancellation ends this migration and removes its credentials. Imported content, created accounts, applied grants and the report are retained. This migration cannot resume.",
              )
            : t(
                "Remove both saved tokens from Docmost and pause any active work? The tokens remain valid in Notion. Reconnect this workspace to continue work that reads the source.",
              )}
        </Text>
      ),
      labels: { confirm: label, cancel: t("Back") },
      confirmProps: { color: "red" },
      onConfirm: () => void actions.execute(() => api.changeStatus(run.id, action)),
    });
  }
  if (finished(run.status) && !run.connected) return null;
  return (
    <Group gap="xs" wrap="nowrap">
      {active && (
        <Button
          variant="default"
          disabled={actions.busy}
          onClick={() => actions.execute(() => api.changeStatus(run.id, "pause"))}
        >
          {t("Pause")}
        </Button>
      )}
      {canResume && (
        <Button
          disabled={
            !licensed ||
            actions.busy ||
            (!run.connected && !["verification", "permissions"].includes(run.phase)) ||
            run.counts?.some((c) => c.stage === "conflict" && c.count > 0)
          }
          onClick={resume}
        >
          {t("Resume migration")}
        </Button>
      )}
      <Menu position="bottom-end">
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            disabled={actions.busy}
            aria-label={t("Migration actions")}
          >
            <IconDots size={18} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {canReplace && (
            <Menu.Item leftSection={<IconKey size={16} />} onClick={onReplace}>
              {t("Replace credentials")}
            </Menu.Item>
          )}
          {run.connected && (
            <Menu.Item leftSection={<IconKeyOff size={16} />} onClick={() => confirm("remove-credentials")}>
              {t("Remove saved credentials")}
            </Menu.Item>
          )}
          {!finished(run.status) && (
            <Menu.Item color="red" leftSection={<IconBan size={16} />} onClick={() => confirm("cancel")}>
              {t("Cancel migration")}
            </Menu.Item>
          )}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

function RunDetail({ importId, licensed }: { importId: string; licensed: boolean }) {
  const { t } = useTranslation();
  const key = useMigrationKey();
  const actions = useRunActions();
  const [replacingCredentials, setReplacingCredentials] = useState(false);
  const [openedReportGeneration, setOpenedReportGeneration] = useState<number | null>(null);
  const [selectionGeneration, setSelectionGeneration] = useState<number | null>(null);
  const query = useQuery({
    queryKey: [...key, importId, "info"],
    queryFn: () => api.getRun(importId),
    gcTime: 0,
    retry: false,
    refetchInterval: (q) => (q.state.data && working(q.state.data.status) ? 3000 : false),
  });
  const run = query.data;
  const canChoose =
    licensed && run?.connected && run.phase === "preflight" && !working(run.status) && !finished(run.status);
  const editing = licensed && run?.phase === "preflight" && run.status === "awaiting_review";
  const verification = run?.status === "awaiting_review" && run.phase === "verification";
  const canConnect =
    licensed &&
    run &&
    !working(run.status) &&
    !finished(run.status) &&
    !["verification", "permissions"].includes(run.phase);
  const showReport = run && (run.generation > 0 || finished(run.status) || !licensed);
  const issueCount = run?.issues?.reduce((total, issue) => total + issue.count, 0) ?? 0;
  return (
    <Stack gap="lg">
      <DocumentTitle title={run?.sourceName || t("Notion migration")} />
      <Anchor component={Link} to={listPath} size="sm" c="dimmed" w="fit-content" underline="hover">
        <Group component="span" wrap="nowrap" gap={6}>
          <IconArrowLeft size={16} aria-hidden />
          {t("All migrations")}
        </Group>
      </Anchor>
      {query.isLoading && (
        <Stack aria-label={t("Loading…")} aria-busy gap="sm">
          <Skeleton w={220} h={22} />
          <Skeleton w={140} h={16} />
        </Stack>
      )}
      {query.isError && (
        <Alert color="red">{getApiErrorMessage(query.error, t("Could not load this migration."))}</Alert>
      )}
      {run && (
        <>
          <Group align="flex-start" justify="space-between" gap="sm">
            <Stack gap="xs" miw={0}>
              <Title order={1} size="h3" style={{ overflowWrap: "anywhere" }}>
                {run.sourceName || t("Notion migration")}
              </Title>
              <Group gap="xs">
                <MigrationStatus status={run.status} />
                <Text size="sm" c="dimmed">
                  {finished(run.status) || run.status === "draft"
                    ? t("Created {{time}}", { time: formatFullDateTime(new Date(run.createdAt)) })
                    : t(stageLabel(run.phase))}
                </Text>
              </Group>
            </Stack>
            <RunControls
              run={run}
              actions={actions}
              licensed={licensed}
              canReplace={canConnect && run.connected}
              onReplace={() => setReplacingCredentials(true)}
            />
          </Group>
          <Divider />
          {run.lastError && (
            <Alert color="yellow" icon={<IconAlertCircle size={16} />}>
              {run.lastError}
            </Alert>
          )}
          {actions.error && (
            <Alert color="red" icon={<IconAlertCircle size={16} />}>
              {actions.error}
            </Alert>
          )}
          {working(run.status) && (
            <Text size="sm" c="dimmed">
              {run.checkingTeamspaces ? t("Waiting for Notion’s teamspace reports. Discovery will continue automatically.") : t(
                "Migration continues when you close this page. Pausing stops processing after the current work unit.",
              )}
            </Text>
          )}
          {canConnect && (!run.connected || replacingCredentials) && (
            <SourceConnection run={run} actions={actions} onClose={() => setReplacingCredentials(false)} />
          )}
          {canChoose && !run.generation && (
            <Stack gap="sm">
              <Title order={2} size="h4">
                {t("Choose content")}
              </Title>
              <RootSelection run={run} actions={actions} />
            </Stack>
          )}
          {editing && (run.unavailableRoots
            ? run.connected && <UnavailableRoots run={run} actions={actions} />
            : <PlanEditor key={`plan-${run.generation}`} run={run} actions={actions} />)}
          {run.phase !== "preflight" && <CreatedSpaces run={run} />}
          {verification && <FinalAccess run={run} licensed={licensed} actions={actions} />}
          {showReport && !editing && !verification && (
            <RunReport key={`report-${run.generation}`} run={run} licensed={licensed} actions={actions} />
          )}
          <Accordion
            multiple
            key={`details-${run.generation}`}
            keepMounted={false}
            order={2}
            onChange={(sections) => {
              if (sections.includes("report")) setOpenedReportGeneration(run.generation);
              setSelectionGeneration(sections.includes("selection") ? run.generation : null);
            }}
          >
            {showReport && (editing || verification) && (
              <Accordion.Item value="report">
                <Accordion.Control>
                  <Group component="span" gap="xs">
                    {t("Migration report")}
                    {issueCount > 0 && <Text component="span" size="sm" c="dimmed">{t("Issues")} ({issueCount})</Text>}
                  </Group>
                </Accordion.Control>
                <Accordion.Panel keepMounted keepMountedMode="display-none">
                  {openedReportGeneration === run.generation && (
                    <RunReport headingVisible={false} run={run} licensed={licensed} actions={actions} />
                  )}
                </Accordion.Panel>
              </Accordion.Item>
            )}
            {canChoose && run.generation > 0 && (
              <Accordion.Item value="selection">
                <Accordion.Control>{t("Change selected content")}</Accordion.Control>
                <Accordion.Panel keepMounted>
                  <RootSelection
                    key={run.unavailableRoots ? "unavailable" : "available"}
                    run={run}
                    actions={actions}
                    active={selectionGeneration === run.generation}
                  />
                </Accordion.Panel>
              </Accordion.Item>
            )}
            {run.plan && !editing && !verification && (
              <Accordion.Item value="plan">
                <Accordion.Control>{t("Saved migration plan")}</Accordion.Control>
                <Accordion.Panel>
                  <PlanSummary run={run} plan={run.plan} />
                </Accordion.Panel>
              </Accordion.Item>
            )}
            <Accordion.Item value="details">
              <Accordion.Control>{t("Migration details")}</Accordion.Control>
              <Accordion.Panel>
                <Stack gap={4}>
                  <Text size="sm" c="dimmed">
                    {t("Migration ID")}
                  </Text>
                  <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                    {run.id}
                  </Text>
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </>
      )}
    </Stack>
  );
}

export default function NotionMigrations() {
  const { t } = useTranslation();
  const { importId } = useParams();
  const { isAdmin } = useUserRole();
  const current = useAtomValue(currentUserAtom);
  const entitlements = useAtomValue(entitlementAtom);
  const licensed = entitlements?.features.includes(Feature.NOTION_IMPORT) ?? false;
  if (!current) return <Skeleton h={20} w={160} />;
  if (!isAdmin)
    return <Alert color="yellow">{t("Only workspace owners and admins can manage migrations.")}</Alert>;
  return (
    <>
      {!importId && (
        <>
          <DocumentTitle title={t("Notion migrations")} />
          <SettingsTitle title={t("Notion migrations")} />
        </>
      )}
      {entitlements !== null && !licensed && (
        <Alert mb="md" color="yellow">
          {t(
            "An Enterprise entitlement is required to create or continue migrations. Existing reports and credential removal remain available.",
          )}
        </Alert>
      )}
      {importId ? (
        <RunDetail key={importId} importId={importId} licensed={licensed} />
      ) : (
        <RunList licensed={licensed} />
      )}
    </>
  );
}
