import { useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  PasswordInput,
  Pill,
  Skeleton,
  Stack,
  Tabs,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconRefresh, IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { getApiErrorMessage } from "@/lib/api-error";
import * as api from "./notion-import.service";
import { RootTable, TeamspacePicker } from "./notion-picker";
import { usePlanItems, useRootList } from "./notion-queries";
import { rootId } from "./notion-plan";
import type { RunActions, RunInfo, SearchRoot } from "./notion-import.types";

export function SourceConnection({
  run,
  actions,
  onClose,
}: {
  run: RunInfo;
  actions: RunActions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const token = useRef<HTMLInputElement>(null);
  const adminToken = useRef<HTMLInputElement>(null);
  const [hasOrganizationToken, setHasOrganizationToken] = useState(false);
  const [mapTeamspaces, setMapTeamspaces] = useState(true);
  const connected = run.connected;
  return (
    <form
      autoComplete="off"
      onSubmit={async (event) => {
        event.preventDefault();
        if (actions.busy || saving) return;
        const content = token.current.value.trim();
        const organization = adminToken.current.value.trim();
        if (!content) return;
        if (content.startsWith("adm_")) {
          setError(t("Enter the admin token in the Enterprise field and use a Notion connection token in the first field."));
          return;
        }
        event.currentTarget.reset();
        setHasOrganizationToken(false);
        setSaving(true);
        setError("");
        // Credentials only live in this request. Never pass them to React Query or persistent state.
        const saved = await actions.execute(async () => {
          try {
            return await api.connect(run.id, content, organization || undefined, organization ? mapTeamspaces : undefined);
          } catch {
            setError(
              t("Connection failed. Check the tokens and use the same source workspace when reconnecting."),
            );
          }
        });
        setSaving(false);
        if (saved) onClose();
      }}
    >
      <Stack gap="md" maw={600}>
        <Stack gap={4}>
          <Title order={2} size="h4">
            {connected ? t("Replace credentials") : t("Connect to Notion")}
          </Title>
          <Text size="sm" c="dimmed">
            {t(
              "Share the pages you want to import with your Notion connection. Enable access to content and user email addresses.",
            )}
          </Text>
        </Stack>
        <PasswordInput
          label={t("Notion connection token")}
          placeholder="ntn_…"
          ref={token}
          required
          autoFocus={connected}
          autoComplete="off"
          maxLength={4096}
        />
        <PasswordInput
          label={t("Notion Enterprise admin token (optional)")}
          placeholder="adm_…"
          ref={adminToken}
          onChange={(event) => setHasOrganizationToken(Boolean(event.currentTarget.value.trim()))}
          autoComplete="off"
          maxLength={4096}
          description={
            connected
              ? t("Leave this blank to remove the saved admin token.")
              : t("Add an admin token to select teamspaces and find people and groups.")
          }
        />
        {hasOrganizationToken && run.phase === "preflight" && (
          <Checkbox
            label={t("Map Notion teamspaces")}
            description={t("Selecting teamspaces requires content-analytics:read. Suggesting viewers also requires user-analytics:read.")}
            checked={mapTeamspaces}
            onChange={(event) => setMapTeamspaces(event.currentTarget.checked)}
          />
        )}
        {error && <Alert color="red">{error}</Alert>}
        <Group>
          <Button type="submit" loading={saving} disabled={actions.busy}>
            {t("Connect")}
          </Button>
          {connected && (
            <Button variant="default" disabled={saving} onClick={onClose}>
              {t("Cancel")}
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}

export function UnavailableRoots({ run, actions }: { run: RunInfo; actions: RunActions }) {
  const { t } = useTranslation();
  const { ids, canExclude } = run.unavailableRoots;

  function confirmExclusion() {
    modals.openConfirmModal({
      title: t("Exclude unavailable content?"),
      children: (
        <Text size="sm">
          {t(
            "Keep {{available}} of {{total}} selections and exclude the unavailable items. You can review the plan before starting the migration.",
            { available: run.roots.length - ids.length, total: run.roots.length },
          )}
        </Text>
      ),
      labels: { confirm: t("Exclude and continue"), cancel: t("Cancel") },
      onConfirm: () => void actions.execute(() => api.excludeUnavailable(run.id, run.planVersion, ids)),
    });
  }

  return (
    <Stack gap="sm">
      <Alert color="yellow" title={t("Unavailable content")}>
        <Stack gap="xs">
          <Text size="sm">
            {t(
              "Notion couldn’t read the items below. Check each link and its sharing settings in Notion. Open “Change selected content” to edit the selection or refresh discovery.",
            )}
          </Text>
          <Stack gap={4} mah={180} style={{ overflow: "auto" }}>
            {ids.map((id) => (
              <Anchor
                key={id}
                href={"https://www.notion.so/" + id.replace(/-/g, "")}
                target="_blank"
                rel="noopener noreferrer"
                size="sm"
                w="fit-content"
                style={{ overflowWrap: "anywhere" }}
              >
                {id}
              </Anchor>
            ))}
          </Stack>
        </Stack>
      </Alert>
      {canExclude && (
        <Group>
          <Button disabled={actions.busy} onClick={confirmExclusion}>
            {t("Continue with available content")}
          </Button>
        </Group>
      )}
    </Stack>
  );
}

export function RootSelection({
  run, actions, active = true,
}: { run: RunInfo; actions: RunActions; active?: boolean }) {
  const { t } = useTranslation();
  const [roots, setRoots] = useState(run.roots);
  const [titles, setTitles] = useState<Record<string, string>>(run.rootTitles || {});
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [links, setLinks] = useState("");
  const [addingLinks, setAddingLinks] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [tab, setTab] = useState("teamspaces");
  const showTeams = run.canBrowseTeamspaces && tab === "teamspaces";
  const results = useRootList(run, submitted, active && !showTeams);
  const selection = usePlanItems(roots, (id) => [titles[id], id].join(" "));
  const heading = submitted ? t("Results for “{{query}}”", { query: submitted }) : t("Top-level pages and databases");
  const selected = new Set(roots);


  function select(items: SearchRoot[], checked: boolean) {
    const ids = new Set(items.map((item) => item.id));
    if (checked) {
      setTitles((old) => ({ ...old, ...Object.fromEntries(items.map((item) => [item.id, item.title])) }));
    }
    setRoots((old) => checked ? [...new Set([...old, ...ids])] : old.filter((id) => !ids.has(id)));
    setConfirm(false);
  }

  function addLinks() {
    const ids = links
      .trim()
      .split(/[\s,]+/)
      .map(rootId);
    if (ids.includes(null)) {
      setError(t("Enter valid Notion page or database links or IDs."));
      return;
    }
    setRoots((old) => [...new Set([...old, ...ids])]);
    setLinks("");
    setAddingLinks(false);
    setError("");
    setConfirm(false);
  }
  const pages = (
    <Stack gap="md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const term = query.trim();
          if (term === submitted) void results.refresh();
          else setSubmitted(term);
        }}
      >
        <Group gap="xs" wrap="nowrap">
          <SearchInput
            flex={1}
            miw={0}
            aria-label={t("Search Notion")}
            placeholder={t("Search all pages and databases")}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              if (!e.currentTarget.value.trim()) setSubmitted("");
            }}
            maxLength={500}
          />
          <Button type="submit" variant="default" disabled={!query.trim() || (results.loading && query.trim() === submitted)}>
            {t("Search")}
          </Button>
        </Group>
      </form>
      <Stack gap="xs">
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={500} style={{ overflowWrap: "anywhere" }}>
            {heading}
          </Text>
          {submitted ? (
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => {
                setQuery("");
                setSubmitted("");
              }}
            >
              {t("Back to top level")}
            </Button>
          ) : (
            <ActionIcon
              aria-label={t("Refresh")}
              variant="subtle"
              color="gray"
              loading={results.loading}
              onClick={() => void results.refresh()}
            >
              <IconRefresh size={16} />
            </ActionIcon>
          )}
        </Group>
        {results.error && (
          <Alert color="red">
            {getApiErrorMessage(results.error, t("Could not search Notion. Enter a page link or ID to continue."))}
          </Alert>
        )}
        {results.incomplete && (
          <Alert color="yellow">{t("Notion returned an incomplete list. Refresh or search by title.")}</Alert>
        )}
        {!results.items.length && results.loading && <Skeleton h={100} />}
        {!results.items.length && !results.loading && !results.error && !results.incomplete && (
          <EmptyState
            compact
            icon={IconSearch}
            title={submitted ? t("No results found") : t("No top-level content found")}
            description={submitted ? undefined : t("Search by title or add a link to a shared page or database.")}
          />
        )}
        {results.items.length > 0 && (
          <RootTable items={results.items} selected={selected} select={select} heading={heading} loading={results.loading} />
        )}
        {results.hasNextPage && (
          <Group>
            <Button variant="subtle" size="compact-sm" loading={results.loading} onClick={() => void results.fetchNextPage()}>
              {submitted ? t("Next search results") : t("Load more")}
            </Button>
          </Group>
        )}
      </Stack>
      {addingLinks ? (
        <Stack gap="xs">
          <Textarea
            label={t("Notion links or IDs")}
            description={t("Enter one per line.")}
            autoFocus
            value={links}
            onChange={(event) => setLinks(event.currentTarget.value)}
            autosize
            minRows={2}
          />
          <Group gap="xs">
            <Button variant="default" size="compact-sm" disabled={!links.trim()} onClick={addLinks}>
              {t("Add to selection")}
            </Button>
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => {
                setAddingLinks(false);
                setLinks("");
                setError("");
              }}
            >
              {t("Cancel")}
            </Button>
          </Group>
        </Stack>
      ) : (
        <Group>
          <Button variant="subtle" size="compact-sm" onClick={() => setAddingLinks(true)}>
            {t("Add by link or ID")}
          </Button>
        </Group>
      )}
      {error && <Alert color="red">{error}</Alert>}
    </Stack>
  );

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {showTeams
          ? t("Select teamspaces or expand one to choose specific content. Each selection includes accessible subpages and database rows.")
          : t("Choose content to group into Docmost spaces. Each selection includes accessible subpages and database rows.")}
      </Text>
      {run.canBrowseTeamspaces ? (
        <Tabs value={tab} onChange={setTab}>
          <Tabs.List aria-label={t("Choose content")}>
            <Tabs.Tab value="teamspaces">{t("Teamspaces")}</Tabs.Tab>
            <Tabs.Tab value="pages">{t("Pages and databases")}</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="teamspaces" pt="md">
            <TeamspacePicker run={run} active={active && showTeams} selected={selected} select={select} />
          </Tabs.Panel>
          <Tabs.Panel value="pages" pt="md">{pages}</Tabs.Panel>
        </Tabs>
      ) : pages}
      {showTeams && links.trim() && (
        <Text size="sm" c="dimmed">
          {t("Add or discard the links under Pages and databases before continuing.")}
        </Text>
      )}
      {active && roots.length > 0 && (
        <Stack gap="xs">
          <Text size="sm" fw={500}>
            {t("Selected content ({{total}})", { total: roots.length })}
          </Text>
          {selection.searchable && (
            <SearchInput aria-label={t("Search selected content")} placeholder={t("Search selected content")}
              value={selection.search} onChange={(event) => selection.onSearch(event.currentTarget.value)} />
          )}
          {!selection.items.length && <Text size="sm" c="dimmed">{t("No results found")}</Text>}
          <Pill.Group mah={112} style={{ overflowY: "auto" }}>
            {selection.items.map((id) => (
              <Pill
                key={id}
                withRemoveButton
                maw="100%"
                removeButtonProps={{ "aria-label": t("Remove {{name}}", { name: titles[id] || id }) }}
                onRemove={() => {
                  setRoots((old) => old.filter((root) => root !== id));
                  setConfirm(false);
                }}
              >
                {titles[id] || id}
              </Pill>
            ))}
          </Pill.Group>
          {selection.pagination}
        </Stack>
      )}
      {confirm && (
        <Alert color="yellow">
          {t(
            "Refreshing discovery replaces this inventory and its saved plan. You will review the new results before starting.",
          )}
        </Alert>
      )}
      {roots.length > 1000 && (
        <Text size="sm" c="red">
          {t("Select up to 1,000 pages or databases per migration.")}
        </Text>
      )}
      <Group>
        <Button
          disabled={actions.busy || !roots.length || roots.length > 1000 || Boolean(links.trim())}
          onClick={() => {
            if (run.generation && !confirm) {
              setConfirm(true);
              return;
            }
            void actions.execute(() => api.discover(run.id, run.planVersion, roots));
          }}
        >
          {confirm
            ? t("Replace inventory and discover")
            : run.generation
              ? t("Refresh discovery")
              : t("Discover content")}
        </Button>
      </Group>
    </Stack>
  );
}
