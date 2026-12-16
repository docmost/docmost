import { useState } from "react";
import { Alert, Divider, List, Skeleton, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconUsers } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { SettingsRow } from "@/components/ui/settings-row";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { listPeople } from "./notion-import.service";
import type { PlannedUser, RunInfo } from "./notion-import.types";
import { accountLabel, sourceIdentityTypeLabel, stageLabel } from "./notion-plan";
import { useRunPage } from "./notion-queries";

export function EveryoneAccess({ run }: { run: RunInfo }) {
  const { t } = useTranslation();

  return (
    <Alert color="yellow" title={t("New active members")}>
      <Stack gap="xs">
        <Text size="sm">
          {t("Each new active member uses a seat and inherits Everyone’s access when the migration starts.")}
        </Text>
        {run.defaultSpaces?.length ? (
          <List size="sm" withPadding>
            {run.defaultSpaces.map((space) => (
              <List.Item key={space.slug}>{space.name} · {t(stageLabel(space.role))}</List.Item>
            ))}
          </List>
        ) : (
          <Text size="sm">{t("Everyone currently has no space memberships.")}</Text>
        )}
      </Stack>
    </Alert>
  );
}

interface PeopleMappingProps {
  run: RunInfo;
  users: PlannedUser[];
}

export function PeopleMapping({ run, users }: PeopleMappingProps) {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const page = useRunPage(run, "people", listPeople, { query });
  const selected = new Map(users.map((user) => [user.sourceId, user]));

  return (
    <Stack gap="md" style={{ overflowWrap: "anywhere" }}>
      <Text size="sm" c="dimmed">
        {t("Docmost matches people by email. New members get active accounts unless deactivated in Notion. Existing accounts keep their status. No invitations are sent.")}
      </Text>
      <Text size="sm" c="dimmed">{t("Only people in the Notion workspace directory can get new active accounts. People found only in page content can match existing accounts.")}</Text>
      {workspace?.isScimEnabled && (
        <Text size="sm">{t("Create managed members in your identity provider, then match their workspace emails.")}</Text>
      )}
      {users.some(user => user.mode === "provision") && <EveryoneAccess run={run} />}
      <SearchInput
        placeholder={t("Search people and bots")}
        aria-label={t("Search people and bots")}
        value={search}
        w={260}
        maw="100%"
        onChange={(event) => setSearch(event.currentTarget.value)}
      />
      {page.query.isLoading && (
        <SettingsRow label={<Skeleton w={110} h={14} />} description={<Skeleton w={160} h={12} maw="100%" />}>
          <Skeleton w={200} h={32} maw="100%" />
        </SettingsRow>
      )}
      {page.query.isError && <Alert color="red">{t("Could not load people and bots.")}</Alert>}
      {page.query.data?.items.length === 0 && <EmptyState compact icon={IconUsers} title={t("No people or bots found.")} />}
      {page.query.data?.items.map((person, index) => {
        const user = selected.get(person.sourceId);
        const name = person.name || person.sourceId;
        return (
          <Stack key={person.sourceId} gap="sm">
            {index > 0 && <Divider />}
            <SettingsRow label={name} description={[t(sourceIdentityTypeLabel(person.userType)), person.email].filter(Boolean).join(" · ")}>
              <Text size="sm" c={user ? undefined : "dimmed"}>
                {t(accountLabel(user?.mode))}
              </Text>
            </SettingsRow>
          </Stack>
        );
      })}
      {page.pagination}
    </Stack>
  );
}
