import {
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
import { SettingsRow } from "@/components/ui/settings-row";
import { computeSpaceSlug } from "@/lib/utils";
import type { PlannedSpace, RunInfo } from "./notion-import.types";
import { newSpace } from "./notion-plan";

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

  function update(id: string, patch: Partial<PlannedSpace>) {
    onChange(spaces.map((space) => (space.id === id ? { ...space, ...patch } : space)));
  }

  function rename(space: PlannedSpace, name: string) {
    const customSlug = space.slug && space.slug !== computeSpaceSlug(space.name).toLowerCase();
    update(space.id, { name, slug: customSlug ? space.slug : computeSpaceSlug(name).toLowerCase() });
  }

  function assign(root: string, destination: string | null) {
    if (!destination || spaces.find((space) => space.roots.includes(root))?.id === destination) return;
    onChange(
      spaces.map((space) => {
        const roots = space.roots.filter((id) => id !== root);
        return { ...space, roots: space.id === destination ? [...roots, root] : roots };
      }),
    );
  }

  return (
    <Stack gap="lg">
      <Title order={3} size="h5">{t("Destination spaces")}</Title>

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

      <Stack gap="sm" style={{ overflowWrap: "anywhere" }}>
        <Title order={3} size="h5">{t("Assign content to spaces")}</Title>
        <Text size="sm" c="dimmed">
          {t("Choose a space for each selected page or database. Nested content follows its parent unless you assign it separately.")}
        </Text>
        {run.roots.map((root, index) => {
          const title = run.rootTitles?.[root] || root;
          return (
            <Stack key={root} gap="sm">
              {index > 0 && <Divider />}
              <SettingsRow label={title}>
                <Select
                  variant="inline"
                  size="sm"
                  aria-label={t("Destination for {{name}}", { name: title })}
                  placeholder={t("Choose a destination space")}
                  value={spaces.find((space) => space.roots.includes(root))?.id || null}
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
      </Stack>
    </Stack>
  );
}
