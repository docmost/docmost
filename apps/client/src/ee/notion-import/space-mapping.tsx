import {
  Accordion,
  Button,
  Divider,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { SearchInput } from "@/components/ui/search-input";
import { SettingsRow } from "@/components/ui/settings-row";
import { computeSpaceSlug } from "@/lib/utils";
import type { PlannedSpace, RunInfo } from "./notion-import.types";
import { newSpace } from "./notion-plan";
import { planPageSize, usePlanItems } from "./notion-queries";

interface SpaceMappingProps {
  run: RunInfo;
  spaces: PlannedSpace[];
  onChange: (spaces: PlannedSpace[]) => void;
}

export function SpaceMapping({ run, spaces, onChange }: SpaceMappingProps) {
  const { t } = useTranslation();
  const destinations = spaces.map((space, index) => ({
    value: space.id,
    label: space.name || t("Space {{number}}", { number: index + 1 }),
  }));
  const sourceNames = new Map(run.teamspaces?.flatMap((team) => team.roots.map((id) => [id, team.name] as const)));
  const assigned = new Map(spaces.flatMap((space) => space.roots.map((id) => [id, space.id] as const)));
  const skippedMembers = run.teamspaces?.reduce((sum, team) => sum + team.skippedMembers, 0);
  const manualViewers = run.teamspaces?.filter((team) => team.manualViewers) ?? [];
  const hasViewers = run.teamspaces?.some((team) => team.memberIds.length);
  const pending = run.roots.length - assigned.size;
  const orderedRoots = sourceNames.size
    ? [...run.roots.filter((id) => !sourceNames.has(id)), ...run.roots.filter((id) => sourceNames.has(id))]
    : run.roots;
  const assignments = usePlanItems(orderedRoots, (id) =>
    [run.rootTitles?.[id], id, sourceNames.get(id)].join(" "),
  );

  function update(id: string, patch: Partial<PlannedSpace>) {
    onChange(spaces.map((space) => (space.id === id ? { ...space, ...patch } : space)));
  }

  function rename(space: PlannedSpace, name: string) {
    const customSlug = space.slug && space.slug !== computeSpaceSlug(space.name).toLowerCase();
    update(space.id, { name, slug: customSlug ? space.slug : computeSpaceSlug(name).toLowerCase() });
  }

  function assign(root: string, destination: string | null) {
    if (!destination || assigned.get(root) === destination) return;
    onChange(
      spaces.map((space) => {
        const roots = space.roots.filter((id) => id !== root);
        return { ...space, roots: space.id === destination ? [...roots, root] : roots };
      }),
    );
  }

  return (
    <Stack gap="lg">
      <Stack gap={4}>
        <Title order={3} size="h5">{t("Destination spaces")}</Title>
        {run.teamspaces && (
          <Text size="sm" c="dimmed">
            {sourceNames.size
              ? t("Matched {{matched}} of {{total}} selected items to {{count}} Notion teamspaces. Check for duplicate names before sharing.", {
                  matched: sourceNames.size, total: run.roots.length, count: run.teamspaces.length,
                })
              : t("No teamspace matches were available. Assign the selected content manually.")}
          </Text>
        )}
        {sourceNames.size > 0 && (hasViewers || !manualViewers.length) && (
          <Text size="sm" c="dimmed">
            {hasViewers
              ? t("Matched members start as viewers. Review their space roles in Access.")
              : t("No members were matched. Add people in Access or keep the spaces private.")}
          </Text>
        )}
        {manualViewers.map((team) => (
          <Text key={team.slug} size="sm" fw={500}>
            {t("The viewer list for {{name}} was too large to include in the plan. Add viewers manually in Access or keep the space private.", { name: team.name })}
          </Text>
        ))}
        {skippedMembers > 0 && (
          <Text size="sm" c="dimmed">
            {t("Unmatched teamspace memberships ({{total}})", { total: skippedMembers })}
          </Text>
        )}
      </Stack>

      {spaces.map((space, index) => (
        <Stack key={space.id} gap="sm" role="group" aria-label={destinations[index].label}>
          {index > 0 && <Divider />}
          <SimpleGrid minColWidth="min(100%, 14rem)" autoFlow="auto-fit" spacing="sm">
            <TextInput
              label={t("Space name")}
              required
              maxLength={100}
              value={space.name}
              onChange={(event) => rename(space, event.currentTarget.value)}
            />
            <TextInput
              label={t("Space slug")}
              required
              maxLength={100}
              value={space.slug}
              onChange={(event) => update(space.id, { slug: event.currentTarget.value.toLowerCase() })}
            />
          </SimpleGrid>
          <Textarea
            label={t("Description")}
            value={space.description || ""}
            maxLength={500}
            onChange={(event) => update(space.id, { description: event.currentTarget.value })}
            autosize
            minRows={1}
          />
          {spaces.length > 1 && (
            <Group justify="flex-end">
              <Button
                variant="subtle"
                size="xs"
                color="red"
                disabled={space.roots.length > 0 || space.grants.length > 0}
                onClick={() => onChange(spaces.filter((entry) => entry.id !== space.id))}
              >
                {t("Remove space {{number}}", { number: index + 1 })}
              </Button>
            </Group>
          )}
        </Stack>
      ))}
      <Group>
        <Button
          variant="default"
          size="xs"
          leftSection={<IconPlus size={16} aria-hidden />}
          onClick={() => onChange([...spaces, newSpace()])}
        >
          {t("Add a destination space")}
        </Button>
      </Group>

      <Accordion order={3} keepMounted={false} defaultValue={pending > 0 || run.roots.length <= planPageSize ? "assignments" : null}>
        <Accordion.Item value="assignments">
          <Accordion.Control>
            {t("Content assignments ({{total}})", { total: run.roots.length })}
            {pending > 0 && (
              <Text component="span" display="block" size="sm" c="orange">
                {t("Unassigned selections ({{total}})", { total: pending })}
              </Text>
            )}
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="sm" style={{ overflowWrap: "anywhere" }}>
              <Text size="sm" c="dimmed">
                {t("Nested content follows its parent unless you assign it separately.")}
              </Text>
              {assignments.searchable && (
                <SearchInput aria-label={t("Search assignments")} placeholder={t("Search assignments")}
                  value={assignments.search} onChange={(event) => assignments.onSearch(event.currentTarget.value)} />
              )}
              {!assignments.items.length && <Text size="sm" c="dimmed">{t("No results found")}</Text>}
              {assignments.items.map((root, index) => {
                const title = run.rootTitles?.[root] || root;
                return (
                  <Stack key={root} gap="sm">
                    {index > 0 && <Divider />}
                    <SettingsRow label={title} description={sourceNames.has(root) && t("Notion teamspace · {{name}}", { name: sourceNames.get(root) })}>
                      <Select
                        variant="inline"
                        size="sm"
                        aria-label={t("Destination for {{name}}", { name: title })}
                        placeholder={t("Choose a destination space")}
                        value={assigned.get(root) || null}
                        data={destinations}
                        allowDeselect={false}
                        w={220}
                        maw="100%"
                        onChange={(destination) => assign(root, destination)}
                      />
                    </SettingsRow>
                  </Stack>
                );
              })}
              {assignments.pagination}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Stack>
  );
}
