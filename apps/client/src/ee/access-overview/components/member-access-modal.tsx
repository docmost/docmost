import { useState } from "react";
import { Badge, Button, Group, Modal, Tabs, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconUsersGroup } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { getUserProfileUrl } from "@/lib/config";
import { formatMemberCount } from "@/lib/utils";
import { getUserRoleLabel } from "@/features/workspace/types/user-role-data";
import {
  useMemberAccessGroupsQuery,
  useMemberAccessSpacesQuery,
  useMemberAccessSummaryQuery,
} from "@/ee/access-overview/queries/access-overview-query";
import { formatAccessRoute } from "@/ee/access-overview/access-overview.utils";
import { AccessList } from "./access-list";
import { AccessSpaceRow } from "./access-space-row";
import classes from "./access-overview.module.css";

type MemberAccessModalProps = {
  opened: boolean;
  onClose: () => void;
  member: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
    role: string;
    deactivatedAt?: Date | null;
  };
};

export function MemberAccessModal({
  opened,
  onClose,
  member,
}: MemberAccessModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<string | null>("spaces");
  const [spaceSearch, setSpaceSearch] = useState("");
  const [groupSearch, setGroupSearch] = useState("");
  const [debouncedSpaceSearch] = useDebouncedValue(spaceSearch, 300);
  const [debouncedGroupSearch] = useDebouncedValue(groupSearch, 300);

  const summary = useMemberAccessSummaryQuery(member.id, opened);
  const spaces = useMemberAccessSpacesQuery(
    member.id,
    debouncedSpaceSearch,
    opened,
  );
  const groups = useMemberAccessGroupsQuery(
    member.id,
    debouncedGroupSearch,
    opened,
  );
  const spaceItems = spaces.data?.pages.flatMap((p) => p.items) ?? [];
  const groupItems = groups.data?.pages.flatMap((p) => p.items) ?? [];
  const roleLabel = getUserRoleLabel(member.role);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size={520}
      centered
      title={
        <Group gap="sm" wrap="nowrap">
          <span aria-hidden>
            <CustomAvatar avatarUrl={member.avatarUrl} name={member.name} />
          </span>
          <Text fw={600} lineClamp={1}>
            {t("Access for {{name}}", { name: member.name })}
          </Text>
        </Group>
      }
    >
      <Group gap="sm" mb="sm" wrap="nowrap" justify="space-between">
        <Group gap={6} wrap="nowrap" miw={0}>
          <Text fz="xs" c="dimmed" lineClamp={1}>
            {member.email}
            {roleLabel ? ` · ${t(roleLabel)}` : ""}
          </Text>
          {member.deactivatedAt && (
            <Badge variant="light" color="orange" size="sm">
              {t("Deactivated")}
            </Badge>
          )}
        </Group>
        <Button
          variant="default"
          size="compact-sm"
          component={Link}
          to={getUserProfileUrl(member.id)}
          onClick={onClose}
        >
          {t("View profile")}
        </Button>
      </Group>
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List>
          <Tabs.Tab value="spaces">
            {summary.data
              ? t("Spaces {{count}}", { count: summary.data.spaceCount })
              : t("Spaces")}
          </Tabs.Tab>
          <Tabs.Tab value="groups">
            {summary.data
              ? t("Groups {{count}}", { count: summary.data.groupCount })
              : t("Groups")}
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
            emptyDescription={t("This member has no space access.")}
            hasNextPage={spaces.hasNextPage}
            fetchNextPage={spaces.fetchNextPage}
            isFetchingNextPage={spaces.isFetchingNextPage}
          >
            {spaceItems.map((space) => (
              <AccessSpaceRow
                key={space.id}
                space={space}
                description={formatAccessRoute(space, t)}
              />
            ))}
          </AccessList>
        </Tabs.Panel>

        <Tabs.Panel value="groups">
          <AccessList
            query={groupSearch}
            onQueryChange={setGroupSearch}
            isSearching={!!debouncedGroupSearch}
            searchPlaceholder={t("Search groups")}
            isPending={groups.isPending}
            isError={groups.isError}
            refetch={groups.refetch}
            isEmpty={groupItems.length === 0}
            emptyTitle={t("No groups")}
            emptyDescription={t("This member isn't in any groups.")}
            hasNextPage={groups.hasNextPage}
            fetchNextPage={groups.fetchNextPage}
            isFetchingNextPage={groups.isFetchingNextPage}
          >
            {groupItems.map((group) => (
              <div key={group.id} className={classes.row}>
                <div className={classes.groupIcon}>
                  <IconUsersGroup size={16} />
                </div>
                <div className={classes.rowBody}>
                  <Group gap={6} wrap="nowrap">
                    <span className={classes.rowName}>{group.name}</span>
                    {group.isDefault && (
                      <Badge variant="light" color="gray" size="sm">
                        {t("Default")}
                      </Badge>
                    )}
                  </Group>
                  <Text fz="xs" c="dimmed" lineClamp={1}>
                    {t("Grants access to {{count}} spaces", {
                      count: group.spaceCount,
                    })}
                  </Text>
                </div>
                <Text fz="xs" c="dimmed" className={classes.rowEnd}>
                  {formatMemberCount(group.memberCount, t)}
                </Text>
              </div>
            ))}
          </AccessList>
        </Tabs.Panel>
      </Tabs>
    </Modal>
  );
}
