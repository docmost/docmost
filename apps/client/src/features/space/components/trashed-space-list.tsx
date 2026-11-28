import {
  ActionIcon,
  Alert,
  Badge,
  Group,
  Menu,
  Skeleton,
  Table,
  Text,
} from "@mantine/core";
import {
  IconDots,
  IconInfoCircle,
  IconRestore,
  IconTrash,
} from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Paginate from "@/components/common/paginate.tsx";
import NoTableResults from "@/components/common/no-table-results.tsx";
import { UserInfo } from "@/components/common/user-info.tsx";
import { AutoTooltipText } from "@/components/ui/auto-tooltip-text.tsx";
import { CustomAvatar } from "@/components/ui/custom-avatar.tsx";
import { AvatarIconType } from "@/features/attachments/types/attachment.types.ts";
import PermanentlyDeleteSpaceModal from "@/features/space/components/permanently-delete-space-modal.tsx";
import {
  useRestoreSpaceMutation,
  useTrashedSpacesQuery,
} from "@/features/space/queries/space-query.ts";
import { ISpace } from "@/features/space/types/space.types.ts";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { formattedDate } from "@/lib/time";

type TrashedSpaceListProps = {
  search: string;
  cursor: string | undefined;
  goNext: (cursor: string) => void;
  goPrev: () => void;
};

const SKELETON_WIDTHS = [160, 120, 190, 140, 170];

export default function TrashedSpaceList({
  search,
  cursor,
  goNext,
  goPrev,
}: TrashedSpaceListProps) {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const retentionDays = workspace?.trashRetentionDays ?? 30;
  const { data, isLoading } = useTrashedSpacesQuery(
    { cursor, query: search },
    true,
  );
  const restoreMutation = useRestoreSpaceMutation();
  const [spaceToDelete, setSpaceToDelete] = useState<ISpace | null>(null);

  return (
    <>
      <Alert icon={<IconInfoCircle size={16} />} variant="light" color="red">
        <Text size="sm" lh={1.35}>
          {t("Spaces in trash are permanently deleted after {{count}} days.", {
            count: retentionDays,
          })}
        </Text>
      </Alert>

      <Table.ScrollContainer minWidth={500}>
        <Table highlightOnHover verticalSpacing="sm" layout="fixed">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w="40%">{t("Space")}</Table.Th>
              <Table.Th style={{ whiteSpace: "nowrap" }}>
                {t("Deleted by")}
              </Table.Th>
              <Table.Th style={{ whiteSpace: "nowrap" }}>
                {t("Deleted at")}
              </Table.Th>
              <Table.Th w={50} aria-label={t("Action")} />
            </Table.Tr>
          </Table.Thead>

          <Table.Tbody
            role={isLoading ? "status" : undefined}
            aria-busy={isLoading}
          >
            {isLoading ? (
              SKELETON_WIDTHS.map((width, index) => (
                <Table.Tr key={index}>
                  <Table.Td>
                    <Group gap="sm" wrap="nowrap">
                      <Skeleton circle h={32} w={32} />
                      <Skeleton h={12} w={width} />
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Skeleton h={12} w={width - 40} />
                  </Table.Td>
                  <Table.Td>
                    <Skeleton h={12} w={80} />
                  </Table.Td>
                  <Table.Td />
                </Table.Tr>
              ))
            ) : data?.items.length > 0 ? (
              data.items.map((space) => (
                <Table.Tr key={space.id}>
                  <Table.Td>
                    <Group gap="sm" wrap="nowrap">
                      <CustomAvatar
                        color="initials"
                        avatarUrl={space.logo}
                        type={AvatarIconType.SPACE_ICON}
                        variant="filled"
                        name={space.name}
                      />
                      <div style={{ minWidth: 0, overflow: "hidden" }}>
                        <Group gap="xs" wrap="wrap" style={{ rowGap: 2 }}>
                          <AutoTooltipText fz="sm" fw={500} lineClamp={1}>
                            {space.name}
                          </AutoTooltipText>
                          {space.isPersonal && (
                            <Badge
                              variant="light"
                              size="xs"
                              color="gray"
                              style={{ flexShrink: 0 }}
                            >
                              {t("Personal space")}
                            </Badge>
                          )}
                          {space.archivedAt && (
                            <Badge
                              variant="light"
                              size="xs"
                              color="gray"
                              style={{ flexShrink: 0 }}
                            >
                              {t("Archived")}
                            </Badge>
                          )}
                        </Group>
                        <Text fz="xs" c="dimmed" lineClamp={2}>
                          {space.description}
                        </Text>
                      </div>
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    {space.deletedBy ? (
                      <UserInfo user={space.deletedBy} size="sm" />
                    ) : (
                      <Text size="sm" c="dimmed">
                        {t("Unknown")}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text
                      c="dimmed"
                      style={{ whiteSpace: "nowrap" }}
                      size="xs"
                      fw={500}
                    >
                      {formattedDate(space.deletedAt)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Menu>
                      <Menu.Target>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          aria-label={t("Actions for {{name}}", {
                            name: space.name,
                          })}
                        >
                          <IconDots size={20} stroke={1.5} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        {space.permissions?.canRestore && (
                          <Menu.Item
                            leftSection={<IconRestore size={16} />}
                            onClick={() => restoreMutation.mutate(space.id)}
                          >
                            {t("Restore")}
                          </Menu.Item>
                        )}
                        {space.permissions?.canPermanentlyDelete && (
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={16} />}
                            onClick={() => setSpaceToDelete(space)}
                          >
                            {t("Permanently delete")}
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))
            ) : (
              <NoTableResults colSpan={4} text={t("No spaces in trash")} />
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      {data?.items.length > 0 && (
        <Paginate
          hasPrevPage={data?.meta?.hasPrevPage}
          hasNextPage={data?.meta?.hasNextPage}
          onNext={() => goNext(data?.meta?.nextCursor)}
          onPrev={goPrev}
        />
      )}

      {spaceToDelete && (
        <PermanentlyDeleteSpaceModal
          space={spaceToDelete}
          opened
          onClose={() => setSpaceToDelete(null)}
        />
      )}
    </>
  );
}
