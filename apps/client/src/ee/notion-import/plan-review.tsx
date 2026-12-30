import { useState } from "react";
import { useAtomValue } from "jotai";
import { Accordion, Alert, Anchor, Box, Button, Divider, Group, List, SimpleGrid, Stack, Table, Tabs, Text, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import Paginate from "@/components/common/paginate";
import { SearchInput } from "@/components/ui/search-input";
import { SettingsRow } from "@/components/ui/settings-row";
import { userAtom } from "@/features/user/atoms/current-user-atom";
import { savePlan, start, applyAccess } from "./notion-import.service";
import { accountLabel, initialPlan, planError, stageLabel, summaryCounts } from "./notion-plan";
import { planPageSize, usePlanItems } from "./notion-queries";
import { SpaceMapping } from "./space-mapping";
import { PeopleMapping, EveryoneAccess } from "./people-mapping";
import { PlanAccess } from "./plan-access";
import type { Grant, ImportPlan, RunActions, RunInfo } from "./notion-import.types";

function Limitations({ beforeStart = false }: { beforeStart?: boolean }) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Text component="h3" size="sm" fw={600}>{beforeStart ? t("Before you migrate") : t("Import limitations")}</Text>
      <List size="sm" spacing="xs">
        <List.Item>{t("This migration skips Notion comments.")}</List.Item>
        <List.Item>{t("Notion teamspace roles and page restrictions are unavailable. Space members can view every page without a Docmost restriction.")}</List.Item>
        <List.Item>{t("A row with a separate audience keeps its Base private to the migration administrators.")}</List.Item>
        <List.Item>{t("Review the inventory and issues for inaccessible content, approximations and skipped items.")}</List.Item>
      </List>
    </Stack>
  );
}

function ReviewDetails({ entries }: { entries: string[] }) {
  const { t } = useTranslation();
  const page = usePlanItems(entries, (label) => label);
  return (
    <Stack gap="sm" style={{ overflowWrap: "anywhere" }}>
      {page.searchable && (
        <SearchInput aria-label={t("Search")} placeholder={t("Search")} value={page.search}
          onChange={(event) => page.onSearch(event.currentTarget.value)} />
      )}
      {!page.items.length && <Text size="sm" c="dimmed">{t("No results found")}</Text>}
      {page.items.map((entry, index) => <Text key={index} size="sm">{entry}</Text>)}
      {page.pagination}
    </Stack>
  );
}

export function PlanSummary({ run, plan }: { run: RunInfo; plan: ImportPlan }) {
  const { t } = useTranslation();
  const counts = summaryCounts(plan);
  const names = run.userLabels || {};
  const groups = new Map(plan.groups.map((group) => [group.id, group.name]));
  const [opened, setOpened] = useState<string | null>("spaces");
  const [offset, setOffset] = useState(0);
  const visible = <T,>(items: T[]) => items.slice(offset, offset + planPageSize);

  function details(title: string, label: string, entries: () => string[]) {
    return (
      <Anchor component="button" type="button" size="sm" aria-label={title}
        onClick={() => modals.open({ title, centered: true, children: <ReviewDetails entries={entries()} /> })}>
        {label}
      </Anchor>
    );
  }

  function grants(entries: Grant[], target: string) {
    const describe = (grant: Grant) => {
      const name = grant.userId ? names[grant.userId] || grant.userId : t("Group · {{name}}", { name: groups.get(grant.groupId) || grant.groupId });
      return name + " · " + t(stageLabel(grant.role));
    };
    if (entries.length > 3) {
      return details(t("Access to {{name}}", { name: target }), t("Grants ({{total}})", { total: entries.length }),
        () => entries.map(describe));
    }
    return entries.map((grant, index) => <Text key={index} size="sm">{describe(grant)}</Text>);
  }

  const sections = [
    {
      value: "spaces",
      name: t("Destination spaces"),
      count: counts.spaces,
      summary: t("Selected pages and databases: {{roots}} · Space grants: {{spaceGrants}}", counts),
      empty: t("No spaces"),
      columns: [t("Space"), t("Notion content"), t("Space access")],
      rows: () => visible(plan.spaces).map((space, index) => {
        const name = space.name || t("Space {{number}}", { number: offset + index + 1 });
        return [
          <><Text size="sm" fw={500}>{name}</Text>
            <Text size="xs" c="dimmed">/s/{space.slug}</Text>
            {space.description && <Text size="xs" c="dimmed">{space.description}</Text>}</>,
          space.roots.length
            ? details(t("Selected content in {{name}}", { name }), t("{{count}} selected items", { count: space.roots.length }),
                () => space.roots.map((id) => run.rootTitles?.[id] || id))
            : <Text size="sm">{t("No selected content")}</Text>,
          space.grants.length ? grants(space.grants, name) : <Text size="sm">{t("Migration administrators only")}</Text>,
        ];
      }),
    },
    {
      value: "accounts",
      name: t("Reviewed accounts"),
      count: plan.users.length,
      summary: t("{{matched}} matched · {{provisioned}} new active · {{inactive}} new deactivated", counts),
      empty: t("No accounts to match or create"),
      columns: [t("Person"), t("Account mapping")],
      rows: () => visible(plan.users).map((user) => [
        <Text size="sm" fw={500}>{names[user.sourceId] || user.sourceId}</Text>,
        t(accountLabel(user.mode)),
      ]),
    },
    {
      value: "groups",
      name: t("Reviewed groups"),
      count: counts.groups,
      summary: t("Group memberships: {{memberships}}", counts),
      empty: t("No groups"),
      columns: [t("Group"), t("Members")],
      rows: () => visible(plan.groups).map((group) => [
        <Text size="sm" fw={500}>{group.name}</Text>,
        group.memberIds.length
          ? details(t("Members of {{name}}", { name: group.name }), t("Members ({{total}})", { total: group.memberIds.length }),
              () => group.memberIds.map((id) => names[id] || id))
          : t("No members"),
      ]),
    },
    {
      value: "pages",
      name: t("Reviewed page access"),
      count: plan.pagePermissions.length,
      summary: t("Restricted pages: {{restrictions}} · Page grants: {{pageGrants}}", counts),
      columns: [t("Page"), t("Page access")],
      rows: () => visible(plan.pagePermissions).map((rule) => {
        const title = run.rootTitles?.[rule.pageId] || rule.pageId;
        return [
          <Text size="sm">{title}</Text>,
          <><Text size="sm" fw={500}>{rule.access === "inherit" ? t("Inherit") : t("Restricted")}</Text>{grants(rule.grants, title)}</>,
        ];
      }),
    },
  ];

  return (
    <Stack gap="md" miw={0}>
      <Accordion value={opened} onChange={(value) => { setOpened(value); setOffset(0); }} keepMounted={false} order={3}>
        {sections.filter((section) => section.value !== "pages" || section.count > 0).map((section) => (
          <Accordion.Item value={section.value} key={section.value}>
            {section.count === 0 ? (
              <Box px="md" py="sm">
                <SettingsRow label={section.name} description={section.empty} />
              </Box>
            ) : <>
              <Accordion.Control>
                <Group component="span" gap="xs">
                  <Text component="span" size="sm" fw={500}>{section.name}</Text>
                  <Text component="span" size="sm" c="dimmed">{section.count}</Text>
                </Group>
                <Text component="span" display="block" size="xs" c="dimmed" mt={2}>{section.summary}</Text>
              </Accordion.Control>
              <Accordion.Panel style={{ overflowWrap: "anywhere" }}>
                {opened === section.value && (
                  section.value === "spaces" || section.value === "pages" ? (
                    <Stack gap="sm">
                      {section.rows().map(([item, ...fields], row) => (
                        <Stack key={row} gap="sm">
                          {row > 0 && <Divider />}
                          <SimpleGrid minColWidth="min(100%, 12rem)" autoFlow="auto-fit" spacing="md" verticalSpacing="xs">
                            <Box miw={0}>{item}</Box>
                            {fields.map((field, index) => (
                              <Stack key={section.columns[index + 1]} gap={2} miw={0}>
                                <Text size="xs" c="dimmed">{section.columns[index + 1]}</Text>
                                <Box>{field}</Box>
                              </Stack>
                            ))}
                          </SimpleGrid>
                        </Stack>
                      ))}
                    </Stack>
                  ) : <Table aria-label={section.name} data={{ head: section.columns, body: section.rows() }} />
                )}
                {opened === section.value && (
                  <Paginate hasPrevPage={offset > 0} hasNextPage={offset + planPageSize < section.count}
                    onPrev={() => setOffset(offset - planPageSize)} onNext={() => setOffset(offset + planPageSize)} />
                )}
              </Accordion.Panel>
            </>}
          </Accordion.Item>
        ))}
      </Accordion>
      {run.phase === "preflight" && counts.provisioned > 0 && <EveryoneAccess run={run} />}
    </Stack>
  );
}

export function PlanEditor({ run, actions }: { run: RunInfo; actions: RunActions }) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState(() => initialPlan(run));
  const [saved, setSaved] = useState(run.plan);
  const [version, setVersion] = useState(run.planVersion);
  const labels = run.userLabels || {};
  const [tab, setTab] = useState(run.plan ? "review" : "spaces");
  const [validation, setValidation] = useState("");
  const stale = version !== run.planVersion;
  const dirty = plan !== saved;

  function change(next: ImportPlan) {
    setPlan(next);
    setValidation("");
  }

  async function save() {
    const message = planError(plan, run.roots);
    if (message) {
      setValidation(message);
      return;
    }
    const result = await actions.execute(() => savePlan(run.id, version, plan));
    if (result) {
      setVersion(result.planVersion);
      setPlan(result.plan);
      setSaved(result.plan);
      setValidation("");
      setTab("review");
    }
  }

  function reload() {
    setPlan(initialPlan(run));
    setSaved(run.plan);
    setVersion(run.planVersion);
    setValidation("");
    setTab("review");
  }

  function confirmStart() {
    modals.openConfirmModal({
      title: t("Start migration"),
      children: (
        <Stack gap="sm">
          <Text size="sm">{t("Start this one-time migration? The plan is fixed once processing starts. Access to imported spaces is applied after verification.")}</Text>
          {plan.users.some(user => user.mode === "provision") && <EveryoneAccess run={run} />}
        </Stack>
      ),
      labels: { confirm: t("Start migration"), cancel: t("Cancel") },
      onConfirm: () => void actions.execute(() => start(run.id, version)),
    });
  }

  return (
    <Stack gap="md" miw={0}>
      <Title order={2} size="h4">{t("Review migration plan")}</Title>
      {stale && (
        <Alert color="yellow">
          <Stack gap="xs">
            <Text size="sm">{t("Another admin changed this plan. Load the latest version to review their changes and discard this draft.")}</Text>
            <Group><Button size="compact-sm" variant="default" onClick={reload}>{t("Load latest plan")}</Button></Group>
          </Stack>
        </Alert>
      )}
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List aria-label={t("Review migration plan")}>
          <Tabs.Tab value="spaces">{t("Spaces")}</Tabs.Tab>
          <Tabs.Tab value="people">{t("People")}</Tabs.Tab>
          <Tabs.Tab value="access">{t("Access")}</Tabs.Tab>
          <Tabs.Tab value="review">{t("Review")}</Tabs.Tab>
        </Tabs.List>
        <fieldset disabled={actions.busy || stale} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <Tabs.Panel value="spaces" pt="md">
            <SpaceMapping run={run} spaces={plan.spaces} onChange={(spaces) => change({ ...plan, spaces })} />
          </Tabs.Panel>
          <Tabs.Panel value="people" pt="md">
            <PeopleMapping run={run} users={plan.users} />
          </Tabs.Panel>
          <Tabs.Panel value="access" pt="md"><PlanAccess run={run} plan={plan} labels={labels} onChange={change} /></Tabs.Panel>
        </fieldset>
        <Tabs.Panel value="review" pt="md">
          <Stack gap="lg"><PlanSummary run={run} plan={plan} /><Limitations beforeStart /></Stack>
        </Tabs.Panel>
      </Tabs>
      {validation && <Alert color="red">{t(validation)}</Alert>}
      <Group gap="sm">
        <Button disabled={actions.busy || stale || !dirty} variant={dirty ? "filled" : "default"} onClick={save}>{t("Save plan")}</Button>
        {tab === "review" && (
          <Button disabled={actions.busy || stale || dirty || !run.connected} variant={dirty ? "default" : "filled"} onClick={confirmStart}>
            {t("Start migration")}
          </Button>
        )}
        {!dirty && !stale && <Text size="xs" c="dimmed">{t("Saved plan · Version {{number}}", { number: version })}</Text>}
      </Group>
    </Stack>
  );
}

export function FinalAccess({ run, actions, licensed }: { run: RunInfo; actions: RunActions; licensed: boolean }) {
  const { t } = useTranslation();
  const user = useAtomValue(userAtom);
  const plan = run.plan;
  if (!plan) return null;
  const counts = summaryCounts(plan);
  const hasGrants = counts.spaceGrants + counts.pageGrants + counts.memberships > 0;

  function confirm(keepPrivate: boolean) {
    const label = keepPrivate ? t("Finish privately") : t("Apply reviewed access");
    modals.openConfirmModal({
      title: label,
      children: (
        <Stack gap="sm">
          <Text size="sm">{keepPrivate
            ? t("Keep the imported spaces private to migration administrators? Pending grants and group memberships will be skipped. New accounts keep their status.")
            : t("Apply the reviewed restrictions, group memberships and space and page grants? This can give members access to imported content.")}</Text>
          {user?.id && user.id !== run.actorId && (
            <Text size="sm">{t("Taking over gives you admin access to the imported spaces and edit access to their restricted pages. Previous workspace admins can retain this access while they hold their role. Migration-only access is removed from former admins.")}</Text>
          )}
        </Stack>
      ),
      labels: { confirm: label, cancel: t("Cancel") },
      onConfirm: () => void actions.execute(() => applyAccess(run.id, run.planVersion, keepPrivate)),
    });
  }

  return (
    <Stack gap="md" miw={0}>
      <div>
        <Title order={2} size="h4">{t("Verify and finish")}</Title>
        <Text size="sm" c="dimmed">{t("Review the imported spaces, issues and access decisions before finishing.")}</Text>
      </div>
      <PlanSummary run={run} plan={plan} />
      <Limitations />
      <Group gap="sm">
        <Button disabled={!licensed || actions.busy} variant={hasGrants ? "default" : "filled"} onClick={() => confirm(true)}>{t("Finish privately")}</Button>
        {hasGrants && <Button disabled={!licensed || actions.busy} onClick={() => confirm(false)}>{t("Apply reviewed access")}</Button>}
      </Group>
    </Stack>
  );
}
