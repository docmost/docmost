import { useState } from "react";
import { Alert, Button, Divider, Group, Modal, MultiSelect, Skeleton, Stack, Text } from "@mantine/core";
import { IconUsersGroup } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsRow } from "@/components/ui/settings-row";
import { getApiErrorMessage } from "@/lib/api-error";
import { getSnapshot, listItems } from "./notion-import.service";
import type { ImportItem, PlannedGroup, RunInfo } from "./notion-import.types";
import { useRunPage } from "./notion-queries";

type Membership = { member?: { user_id?: string }; user_id?: string };
type GroupPreview = { group: PlannedGroup; available: Set<string>; complete: boolean };

interface GroupSuggestionsProps {
  run: RunInfo;
  groups: PlannedGroup[];
  people: { value: string; label: string }[];
  onAdd: (group: PlannedGroup) => void;
}

export function GroupSuggestions({ run, groups, people, onAdd }: GroupSuggestionsProps) {
  const { t } = useTranslation();
  const page = useRunPage(run, "items", listItems, { type: "group" });
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<GroupPreview>();

  async function inspect(item: ImportItem) {
    setLoading(item.id);
    setError("");
    try {
      const data = await getSnapshot(run.id, item.id);
      const memberships: Membership[] = Array.isArray(data.members) ? data.members : [];
      const available = new Set(memberships.map((member) => member.member?.user_id || member.user_id).filter(Boolean));
      setPreview({
        group: { id: item.sourceId, name: item.title || String(data.name || item.sourceId), memberIds: [] },
        available,
        complete: data.members_complete === true,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, t("Could not read the source group.")));
    } finally {
      setLoading("");
    }
  }

  return (
    <Stack gap="sm" style={{ overflowWrap: "anywhere" }}>
      {page.query.isLoading && (
        <SettingsRow label={<Skeleton w={130} h={14} />}>
          <Skeleton w={100} h={32} />
        </SettingsRow>
      )}
      {page.query.isError && <Alert color="red">{t("Could not load groups.")}</Alert>}
      {page.query.data?.items.length === 0 && (
        <EmptyState compact icon={IconUsersGroup} title={t("No organization groups were discovered.")} />
      )}
      {error && <Alert color="red">{error}</Alert>}
      {page.query.data?.items.map((group, index) => {
        const name = group.title || group.sourceId;
        return (
          <Stack key={group.id} gap="sm">
            {index > 0 && <Divider />}
            <SettingsRow label={name}>
              <Button
                variant="default"
                size="xs"
                aria-label={t("Review group {{name}}", { name })}
                disabled={Boolean(loading) || groups.some((entry) => entry.id === group.sourceId)}
                loading={loading === group.id}
                onClick={() => inspect(group)}
              >
                {t("Review group")}
              </Button>
            </SettingsRow>
          </Stack>
        );
      })}
      {page.pagination}

      <Modal opened={Boolean(preview)} onClose={() => setPreview(undefined)} title={preview?.group.name} centered>
        {preview && (
          <Stack>
            <Text size="sm">
              {t("Choose which direct members to include. Only people with reviewed account mappings can join.")}
            </Text>
            {!preview.complete && (
              <Alert color="yellow">{t("Notion returned an incomplete membership list. Review the group manually.")}</Alert>
            )}
            <MultiSelect
              label={t("Reviewed members")}
              description={t("Source memberships found: {{total}}", { total: preview.available.size })}
              searchable
              hidePickedOptions
              limit={30}
              placeholder={preview.group.memberIds.length ? undefined : t("Search members")}
              nothingFoundMessage={t("No people found.")}
              data={people.filter((person) => preview.available.has(person.value))}
              value={preview.group.memberIds}
              onChange={(memberIds) => setPreview({ ...preview, group: { ...preview.group, memberIds } })}
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setPreview(undefined)}>{t("Cancel")}</Button>
              <Button onClick={() => {
                onAdd(preview.group);
                setPreview(undefined);
              }}>
                {t("Add reviewed group")}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
