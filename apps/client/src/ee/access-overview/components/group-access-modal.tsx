import { useState } from "react";
import { Badge, Group, Modal, Skeleton, Tabs, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconUsersGroup } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { formatMemberCount } from "@/lib/utils";
import { IGroup } from "@/features/group/types/group.types";
import {
  useGroupAccessMembersQuery,
  useGroupAccessSpacesQuery,
  useGroupAccessSummaryQuery,
} from "@/ee/access-overview/queries/access-overview-query";
import { AccessList } from "./access-list";
import { AccessSpaceRow } from "./access-space-row";
import classes from "./access-overview.module.css";

type GroupAccessModalProps = {
  opened: boolean;
  onClose: () => void;
  group: IGroup;
};

export function GroupAccessModal({
  opened,
  onClose,
  group,
}: GroupAccessModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<string | null>("spaces");
  const [spaceSearch, setSpaceSearch] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [debouncedSpaceSearch] = useDebouncedValue(spaceSearch, 300);
  const [debouncedMemberSearch] = useDebouncedValue(memberSearch, 300);

  const summary = useGroupAccessSummaryQuery(group.id, opened);
  const spaces = useGroupAccessSpacesQuery(
    group.id,
    debouncedSpaceSearch,
    opened,
  );
  const members = useGroupAccessMembersQuery(
    group.id,
    debouncedMemberSearch,
    opened,
  );
  const spaceItems = spaces.data?.pages.flatMap((p) => p.items) ?? [];
  const memberItems = members.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size={520}
      centered
      title={
        <Group gap="sm" wrap="nowrap">
          <div className={classes.groupIcon} aria-hidden>
            <IconUsersGroup size={16} />
          </div>
          <Text fw={600} lineClamp={1}>
            {t("Access for {{name}}", { name: group.name })}
          </Text>
        </Group>
      }
    >
      {summary.data ? (
        <Text fz="xs" c="dimmed" mb="sm">
          {formatMemberCount(summary.data.memberCount, t)}
        </Text>
      ) : (
        <Skeleton height={12} width={70} radius="xs" mt={3} mb={19} />
      )}
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List>
          <Tabs.Tab value="spaces">
            {summary.data
              ? t("Spaces {{count}}", { count: summary.data.spaceCount })
              : t("Spaces")}
          </Tabs.Tab>
          <Tabs.Tab value="members">
            {summary.data
              ? t("Members {{count}}", { count: summary.data.memberCount })
              : t("Members")}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="spaces">
          <AccessList
            query={spaceSearch}
            onQueryChange={setSpaceSearch}
            isSearching={!!debouncedSpaceSearch}
            searchPlaceholder={t("Search spaces")}
            isPending={spaces.isPending}
            isError={spaces.isError}
            refetch={spaces.refetch}
            isEmpty={spaceItems.length === 0}
            emptyTitle={t("No spaces")}
            emptyDescription={t("This group has no space access.")}
            hasNextPage={spaces.hasNextPage}
            fetchNextPage={spaces.fetchNextPage}
            isFetchingNextPage={spaces.isFetchingNextPage}
          >
            {spaceItems.map((space) => (
              <AccessSpaceRow key={space.id} space={space} />
            ))}
          </AccessList>
        </Tabs.Panel>

        <Tabs.Panel value="members">
          <AccessList
            query={memberSearch}
            onQueryChange={setMemberSearch}
            isSearching={!!debouncedMemberSearch}
            searchPlaceholder={t("Search members")}
            isPending={members.isPending}
            isError={members.isError}
            refetch={members.refetch}
            isEmpty={memberItems.length === 0}
            emptyTitle={t("No members")}
            emptyDescription={t("This group has no members.")}
            hasNextPage={members.hasNextPage}
            fetchNextPage={members.fetchNextPage}
            isFetchingNextPage={members.isFetchingNextPage}
          >
            {memberItems.map((member) => (
              <div key={member.id} className={classes.row}>
                <CustomAvatar
                  avatarUrl={member.avatarUrl}
                  name={member.name}
                  size={28}
                />
                <div className={classes.rowBody}>
                  <Group gap={6} wrap="nowrap">
                    <span className={classes.rowName}>{member.name}</span>
                    {member.deactivatedAt && (
                      <Badge variant="light" color="orange" size="sm">
                        {t("Deactivated")}
                      </Badge>
                    )}
                  </Group>
                  <Text fz="xs" c="dimmed" lineClamp={1}>
                    {member.email}
                  </Text>
                </div>
              </div>
            ))}
          </AccessList>
        </Tabs.Panel>
      </Tabs>
    </Modal>
  );
}
