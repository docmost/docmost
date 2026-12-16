import { useId, useState } from "react";
import {
  Accordion,
  ActionIcon,
  Alert,
  Button,
  Divider,
  Group,
  MultiSelect,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconFile, IconPlus, IconTrash } from "@tabler/icons-react";
import { nanoid } from "nanoid";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { SettingsRow } from "@/components/ui/settings-row";
import { AccessManifest } from "./access-manifest";
import { GroupSuggestions } from "./group-suggestions";
import { listItems } from "./notion-import.service";
import type { Grant, ImportPlan, PageRule, PlannedGroup, RunInfo } from "./notion-import.types";
import { stageLabel, subjectKey } from "./notion-plan";
import { useRunPage } from "./notion-queries";

type Option = { value: string; label: string };

interface GrantsProps {
  grants: Grant[];
  subjects: Option[];
  target: string;
  space?: boolean;
  onChange: (grants: Grant[]) => void;
}

function Grants({ grants, subjects, target, space, onChange }: GrantsProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const [role, setRole] = useState<Grant["role"]>("reader");
  const roleValues: Grant["role"][] = space ? ["reader", "writer", "admin"] : ["reader", "writer"];
  const roles = roleValues.map((value) => ({ value, label: t(stageLabel(value)) }));
  const used = new Set(grants.map(subjectKey));
  const available = subjects.filter((subject) => !used.has(subject.value));
  const selectedSubject = available.find((subject) => subject.value === selected);
  const names = new Map(subjects.map((subject) => [subject.value, subject.label]));

  function addGrant() {
    if (!selectedSubject) return;
    const value = selectedSubject.value;
    const subject = value.startsWith("group/") ? { groupId: value.slice(6) } : { userId: value.slice(5) };
    onChange([...grants, { ...subject, role }]);
    setSelected(null);
    setRole("reader");
  }

  return (
    <Stack gap="sm">
      {grants.map((grant, index) => {
        const key = subjectKey(grant);
        const name = names.get(key) || grant.userId || grant.groupId;
        const removeLabel = t("Remove access for {{name}} in {{target}}", { name, target });
        const grantRoles = roleValues.includes(grant.role) ? roles : [
          ...roles, { value: grant.role, label: t(stageLabel(grant.role)), disabled: true },
        ];

        return (
          <SettingsRow key={key} label={name}>
            <Group gap="xs" wrap="nowrap">
              <Select<Grant["role"]>
                variant="inline"
                size="sm"
                aria-label={t("Access role for {{name}} in {{target}}", { name, target })}
                value={grant.role}
                data={grantRoles}
                allowDeselect={false}
                w={140}
                onChange={(nextRole) => {
                  if (!nextRole || nextRole === grant.role) return;
                  onChange(grants.map((entry, i) => (i === index ? { ...entry, role: nextRole } : entry)));
                }}
              />
              <Tooltip label={removeLabel}>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={removeLabel}
                  onClick={() => onChange(grants.filter((_, i) => i !== index))}
                >
                  <IconTrash size={16} aria-hidden />
                </ActionIcon>
              </Tooltip>
            </Group>
          </SettingsRow>
        );
      })}
      {available.length > 0 && (
        <Group gap="sm" align="flex-end" role="group" aria-label={target}>
          <Select<string>
            flex="1 1 15rem"
            miw={0}
            label={t("Person or group")}
            placeholder={t("Search for users and groups")}
            nothingFoundMessage={t("No results found")}
            searchable
            limit={30}
            value={selectedSubject?.value ?? null}
            data={available}
            onChange={setSelected}
          />
          <Select<Grant["role"]>
            label={t("Access role")}
            value={role}
            data={roles}
            allowDeselect={false}
            w={140}
            onChange={(nextRole) => { if (nextRole) setRole(nextRole); }}
          />
          <Button
            variant="default"
            aria-label={t("Add grant to {{name}}", { name: target })}
            disabled={!selectedSubject}
            onClick={addGrant}
          >
            {t("Add grant")}
          </Button>
        </Group>
      )}
      {!subjects.length && <Text c="dimmed" size="sm">{t("Map a person or create a group to add a grant.")}</Text>}
    </Stack>
  );
}

interface PagePickerProps {
  run: RunInfo;
  rules: PageRule[];
  onAdd: (id: string, title: string | null) => void;
}

function PagePicker({ run, rules, onAdd }: PagePickerProps) {
  const { t } = useTranslation();
  const [type, setType] = useState("page");
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const page = useRunPage(run, "items", listItems, { type, query });
  const selected = new Set(rules.map((rule) => rule.pageId));
  const available = page.query.data?.items.filter((item) => !selected.has(item.sourceId));

  return (
    <Stack gap="sm">
      <Group gap="sm">
        <SearchInput
          flex="1 1 14rem"
          miw={0}
          placeholder={t("Find a page by title or source ID")}
          aria-label={t("Find a page by title or source ID")}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        <Select
          size="xs"
          w={140}
          aria-label={t("Type")}
          value={type}
          allowDeselect={false}
          onChange={(value) => { if (value) setType(value); }}
          data={["page", "database", "data_source"].map((value) => ({ value, label: t(stageLabel(value)) }))}
        />
      </Group>
      {page.query.isLoading && (
        <SettingsRow label={<Skeleton w={140} h={14} />} description={<Skeleton w={180} h={12} maw="100%" />}>
          <Skeleton w={110} h={32} />
        </SettingsRow>
      )}
      {page.query.isError && <Alert color="red">{t("Could not load pages.")}</Alert>}
      {available?.length === 0 && (
        <EmptyState
          compact
          icon={IconFile}
          title={page.query.data.items.length ? t("These pages already have rules.") : t("No matching pages")}
        />
      )}
      {available?.map((item, index) => {
        const name = item.title || item.sourceId;
        return (
          <Stack gap="sm" key={item.id}>
            {index > 0 && <Divider />}
            <SettingsRow label={name}>
              <Button
                variant="default"
                size="xs"
                aria-label={t("Add page rule for {{name}}", { name })}
                onClick={() => onAdd(item.sourceId, item.title)}
              >
                {t("Add page rule")}
              </Button>
            </SettingsRow>
          </Stack>
        );
      })}
      {page.pagination}
    </Stack>
  );
}

interface PlanAccessProps {
  run: RunInfo;
  plan: ImportPlan;
  labels: Record<string, string>;
  onChange: (plan: ImportPlan) => void;
}

export function PlanAccess({ run, plan, labels, onChange }: PlanAccessProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<string | null>("spaces");
  const [pageNames, setPageNames] = useState<Record<string, string>>(run.rootTitles || {});
  const [showPicker, setShowPicker] = useState(false);
  const pickerId = useId();
  const people = plan.users.map((user) => ({ value: user.sourceId, label: labels[user.sourceId] || user.sourceId }));
  const mappedPeople = new Set(people.map((person) => person.value));
  const subjects = [
    ...people.map((person) => ({ value: "user/" + person.value, label: person.label })),
    ...plan.groups.map((group) => ({
      value: "group/" + group.id,
      label: t("Group · {{name}}", { name: group.name || group.id }),
    })),
  ];

  function changeGroup(id: string, patch: Partial<PlannedGroup>) {
    onChange({ ...plan, groups: plan.groups.map((group) => (group.id === id ? { ...group, ...patch } : group)) });
  }

  function changeRule(id: string, patch: Partial<PageRule>) {
    onChange({
      ...plan,
      pagePermissions: plan.pagePermissions.map((rule) => (rule.pageId === id ? { ...rule, ...patch } : rule)),
    });
  }

  return (
    <Stack gap="md" style={{ overflowWrap: "anywhere" }}>
      <Text size="sm" c="dimmed">
        {t("Only the importing admin has access to new spaces initially. Review each grant. Notion page sharing and public links do not determine Docmost access.")}
      </Text>
      <Accordion order={3} value={section} onChange={setSection}>
        <Accordion.Item value="spaces">
          <Accordion.Control>{t("Space access")}</Accordion.Control>
          <Accordion.Panel>
            <Stack gap="lg">
              {plan.spaces.map((space, index) => {
                const name = space.name || t("Space {{number}}", { number: index + 1 });
                return (
                  <Stack key={space.id} gap="sm">
                    {index > 0 && <Divider />}
                    <Title order={4} size="h5">{name}</Title>
                    {!space.grants.length && <Text size="sm" c="dimmed">{t("Migration administrators only")}</Text>}
                    <Grants
                      space
                      target={name}
                      grants={space.grants}
                      subjects={subjects}
                      onChange={(grants) => onChange({
                        ...plan, spaces: plan.spaces.map((entry) => (entry.id === space.id ? { ...entry, grants } : entry)),
                      })}
                    />
                  </Stack>
                );
              })}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="groups">
          <Accordion.Control>{t("Migration groups")}</Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              {plan.groups.map((group, index) => {
                const name = group.name || t("Group {{number}}", { number: index + 1 });
                const removeLabel = t("Remove group {{name}}", { name });
                const formerMembers = group.memberIds.filter((id) => !mappedPeople.has(id));
                const members = formerMembers.length
                  ? [...people, ...formerMembers.map((id) => ({ value: id, label: labels[id] || id }))]
                  : people;

                return (
                  <Stack key={group.id} gap="sm" role="group" aria-label={name}>
                    {index > 0 && <Divider />}
                    <Group gap="sm" align="flex-end" wrap="nowrap">
                      <TextInput
                        flex={1}
                        miw={0}
                        label={t("Group name")}
                        value={group.name}
                        maxLength={100}
                        onChange={(event) => changeGroup(group.id, { name: event.currentTarget.value })}
                      />
                      <Tooltip label={removeLabel}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          size="lg"
                          aria-label={removeLabel}
                          onClick={() => onChange({ ...plan, groups: plan.groups.filter((entry) => entry.id !== group.id) })}
                        >
                          <IconTrash size={16} aria-hidden />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                    <MultiSelect
                      label={t("Reviewed members")}
                      searchable
                      hidePickedOptions
                      limit={30}
                      placeholder={group.memberIds.length ? undefined : t("Search members")}
                      nothingFoundMessage={t("No people found.")}
                      data={members}
                      value={group.memberIds}
                      onChange={(memberIds) => changeGroup(group.id, { memberIds })}
                    />
                  </Stack>
                );
              })}
              <Group>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<IconPlus size={16} aria-hidden />}
                  onClick={() => onChange({ ...plan, groups: [...plan.groups, { id: nanoid(), name: "", memberIds: [] }] })}
                >
                  {t("Add group")}
                </Button>
              </Group>
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="suggestions">
          <Accordion.Control>{t("Notion organization groups")}</Accordion.Control>
          <Accordion.Panel>
            {section === "suggestions" && (
              <GroupSuggestions
                run={run}
                groups={plan.groups}
                people={people}
                onAdd={(group) => {
                  onChange({ ...plan, groups: [...plan.groups, group] });
                  setSection("groups");
                }}
              />
            )}
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="pages">
          <Accordion.Control>{t("Page rules")}</Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md">
              <Text size="sm" c="dimmed">
                {t("Pages inherit access unless restricted. Page editors can manage page access. A page grant also requires access to its space.")}
              </Text>
              {plan.pagePermissions.map((rule, index) => {
                const name = pageNames[rule.pageId] || rule.pageId;
                const removeLabel = t("Remove page rule for {{name}}", { name });
                return (
                  <Stack key={rule.pageId} gap="sm">
                    {index > 0 && <Divider />}
                    <SettingsRow label={name}>
                      <Group gap="xs" wrap="nowrap">
                        <Select<PageRule["access"]>
                          variant="inline"
                          size="sm"
                          w={140}
                          aria-label={t("Page access for {{name}}", { name })}
                          value={rule.access}
                          allowDeselect={false}
                          data={[
                            { value: "inherit", label: t("Inherit"), disabled: rule.grants.length > 0 },
                            { value: "restricted", label: t("Restricted") },
                          ]}
                          onChange={(access) => {
                            if (access && access !== rule.access) changeRule(rule.pageId, { access });
                          }}
                        />
                        <Tooltip label={removeLabel}>
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            aria-label={removeLabel}
                            onClick={() => onChange({
                              ...plan, pagePermissions: plan.pagePermissions.filter((entry) => entry.pageId !== rule.pageId),
                            })}
                          >
                            <IconTrash size={16} aria-hidden />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </SettingsRow>
                    {rule.access === "restricted" && (
                      <Grants
                        target={name}
                        grants={rule.grants}
                        subjects={subjects}
                        onChange={(grants) => changeRule(rule.pageId, { grants })}
                      />
                    )}
                  </Stack>
                );
              })}
              <Group>
                <Button
                  variant="default"
                  size="xs"
                  aria-expanded={showPicker}
                  aria-controls={showPicker ? pickerId : undefined}
                  onClick={() => setShowPicker(!showPicker)}
                >
                  {showPicker ? t("Close page picker") : t("Choose a page")}
                </Button>
              </Group>
              {section === "pages" && showPicker && (
                <div id={pickerId}>
                  <PagePicker
                    run={run}
                    rules={plan.pagePermissions}
                    onAdd={(id, title) => {
                      onChange({ ...plan, pagePermissions: [...plan.pagePermissions, { pageId: id, access: "restricted", grants: [] }] });
                      if (title) setPageNames((names) => ({ ...names, [id]: title }));
                      setShowPicker(false);
                    }}
                  />
                </div>
              )}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item value="manifest">
          <Accordion.Control>{t("Access manifest")}</Accordion.Control>
          <Accordion.Panel>
            {section === "manifest" && <AccessManifest run={run} plan={plan} onChange={onChange} />}
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Stack>
  );
}
