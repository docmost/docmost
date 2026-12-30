import { useState } from "react";
import {
  Accordion,
  ActionIcon,
  Button,
  Divider,
  Group,
  MultiSelect,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { nanoid } from "nanoid";
import { useTranslation } from "react-i18next";
import Paginate from "@/components/common/paginate";
import { SearchInput } from "@/components/ui/search-input";
import { SettingsRow } from "@/components/ui/settings-row";
import { GroupSuggestions } from "./group-suggestions";
import type { Grant, ImportPlan, PlannedGroup, RunInfo } from "./notion-import.types";
import { stageLabel, subjectKey } from "./notion-plan";

type Option = { value: string; label: string };

interface GrantsProps {
  grants: Grant[];
  subjects: Option[];
  target: string;
  onChange: (grants: Grant[]) => void;
}

function Grants({ grants, subjects, target, onChange }: GrantsProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const [role, setRole] = useState<Grant["role"]>("reader");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const roleValues: Grant["role"][] = ["reader", "writer", "admin"];
  const roles = roleValues.map((value) => ({ value, label: t(stageLabel(value)) }));
  const used = new Set(grants.map(subjectKey));
  const available = subjects.filter((subject) => !used.has(subject.value));
  const selectedSubject = available.find((subject) => subject.value === selected);
  const names = new Map(subjects.map((subject) => [subject.value, subject.label]));
  const limit = 25;
  const query = search.trim().toLowerCase();
  const matches = query
    ? grants.filter((grant) => (names.get(subjectKey(grant)) || subjectKey(grant)).toLowerCase().includes(query))
    : grants;
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / limit) - 1));

  function addGrant() {
    if (!selectedSubject) return;
    const value = selectedSubject.value;
    const subject = value.startsWith("group/") ? { groupId: value.slice(6) } : { userId: value.slice(5) };
    onChange([...grants, { ...subject, role }]);
    setSearch("");
    setPage(Math.floor(grants.length / limit));
    setSelected(null);
    setRole("reader");
  }

  return (
    <Stack gap="sm">
      {(grants.length > limit || search) && (
        <SearchInput
          aria-label={t("Search access in {{target}}", { target })}
          placeholder={t("Search members")}
          value={search}
          onChange={(event) => { setSearch(event.currentTarget.value); setPage(0); }}
          w={260}
          maw="100%"
        />
      )}
      {query && !matches.length && <Text size="sm" c="dimmed">{t("No results found")}</Text>}
      {matches.slice(current * limit, (current + 1) * limit).map((grant) => {
        const key = subjectKey(grant);
        const name = names.get(key) || grant.userId || grant.groupId;
        const removeLabel = t("Remove access for {{name}} in {{target}}", { name, target });
        return (
          <SettingsRow key={key} label={name}>
            <Group gap="xs" wrap="nowrap">
              <Select<Grant["role"]>
                variant="inline"
                size="sm"
                aria-label={t("Access role for {{name}} in {{target}}", { name, target })}
                value={grant.role}
                data={roles}
                allowDeselect={false}
                w={140}
                onChange={(nextRole) => {
                  if (!nextRole || nextRole === grant.role) return;
                  onChange(grants.map((entry) => (entry === grant ? { ...entry, role: nextRole } : entry)));
                }}
              />
              <Tooltip label={removeLabel}>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={removeLabel}
                  onClick={() => onChange(grants.filter((entry) => entry !== grant))}
                >
                  <IconTrash size={16} aria-hidden />
                </ActionIcon>
              </Tooltip>
            </Group>
          </SettingsRow>
        );
      })}
      <Paginate
        hasPrevPage={current > 0}
        hasNextPage={(current + 1) * limit < matches.length}
        onPrev={() => setPage(current - 1)}
        onNext={() => setPage(current + 1)}
      />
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

interface PlanAccessProps {
  run: RunInfo;
  plan: ImportPlan;
  labels: Record<string, string>;
  onChange: (plan: ImportPlan) => void;
}

export function PlanAccess({ run, plan, labels, onChange }: PlanAccessProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<string | null>("spaces");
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
      </Accordion>
    </Stack>
  );
}
