import {
  useDeleteGroupMutation,
  useGroupQuery,
} from "@/features/group/queries/group-query";
import { useNavigate, useParams } from "react-router-dom";
import { Menu, ActionIcon, Text } from "@mantine/core";
import React from "react";
import { IconDots, IconEdit, IconShieldSearch, IconTrash } from "@tabler/icons-react";
import { useDisclosure } from "@mantine/hooks";
import EditGroupModal from "@/features/group/components/edit-group-modal.tsx";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import useUserRole from "@/hooks/use-user-role.tsx";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { GroupAccessModal } from "@/ee/access-overview/components/group-access-modal";
import { IGroup } from "@/features/group/types/group.types.ts";

interface GroupActionMenuProps {
  group?: IGroup;
}

export default function GroupActionMenu(props: GroupActionMenuProps = {}) {
  const { t } = useTranslation();
  const { groupId: routeGroupId } = useParams();
  const groupId = props.group?.id ?? routeGroupId;
  const { data: queriedGroup } = useGroupQuery(props.group ? undefined : groupId);
  const group = props.group ?? queriedGroup;
  const deleteGroupMutation = useDeleteGroupMutation();
  const navigate = useNavigate();
  const [opened, { open, close }] = useDisclosure(false);
  const { isAdmin } = useUserRole();
  const hasAccessOverview = useHasFeature(Feature.ACCESS_OVERVIEW);
  const [accessOpened, { open: openAccess, close: closeAccess }] =
    useDisclosure(false);

  const onDelete = async () => {
    await deleteGroupMutation.mutateAsync(groupId);
    // Only navigate away if we're currently viewing this group's detail page.
    if (routeGroupId === groupId) {
      navigate("/settings/groups");
    }
  };

  const openDeleteModal = () =>
    modals.openConfirmModal({
      title: t("Delete group"),
      children: (
        <Text size="sm">
          {t(
            "Are you sure you want to delete this group? Members will lose access to resources this group has access to.",
          )}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: onDelete,
    });

  return (
    <>
      {group && (
        <>
          <Menu
            shadow="xl"
            position="bottom-end"
            offset={20}
            width={200}
            withArrow
            arrowPosition="center"
          >
            <Menu.Target>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Group actions for {{name}}", { name: group.name })}
              >
                <IconDots size={20} stroke={2} />
              </ActionIcon>
            </Menu.Target>

            <Menu.Dropdown>
              <Menu.Item
                onClick={open}
                disabled={group.isDefault}
                leftSection={<IconEdit size={16} />}
              >
                {t("Edit group")}
              </Menu.Item>
              {hasAccessOverview && (
                <Menu.Item
                  onClick={openAccess}
                  disabled={!isAdmin}
                  leftSection={<IconShieldSearch size={16} />}
                >
                  {t("View access")}
                </Menu.Item>
              )}
              <Menu.Divider />
              <Menu.Item
                c="red"
                onClick={openDeleteModal}
                disabled={group.isDefault}
                leftSection={<IconTrash size={16} stroke={2} />}
              >
                {t("Delete group")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </>
      )}

      {group && hasAccessOverview && accessOpened && (
        <GroupAccessModal
          opened={accessOpened}
          onClose={closeAccess}
          group={group}
        />
      )}

      <EditGroupModal opened={opened} onClose={close} group={group} />
    </>
  );
}
