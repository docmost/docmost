import { Menu, ActionIcon } from "@mantine/core";
import React from "react";
import {
  IconDots,
  IconShieldSearch,
  IconTrash,
  IconUserOff,
  IconUserCheck,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import useUserRole from "@/hooks/use-user-role.tsx";
import { useDisclosure } from "@mantine/hooks";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { MemberAccessModal } from "@/ee/access-overview/components/member-access-modal";
import { useMemberActions } from "@/features/workspace/hooks/use-member-actions.tsx";

interface Props {
  userId: string;
  name: string;
  deactivatedAt: Date | null;
  email: string;
  avatarUrl?: string;
  role: string;
}
export default function MemberActionMenu({
  userId,
  name,
  deactivatedAt,
  email,
  avatarUrl,
  role,
}: Props) {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();

  const hasAccessOverview = useHasFeature(Feature.ACCESS_OVERVIEW);
  const [accessOpened, { open: openAccess, close: closeAccess }] =
    useDisclosure(false);

  const isDeactivated = !!deactivatedAt;

  const { openDeactivateModal, openDeleteModal } = useMemberActions({
    userId,
    isDeactivated,
  });

  return (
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
            c="gray"
            aria-label={t("Member actions for {{name}}", { name })}
          >
            <IconDots size={20} stroke={2} />
          </ActionIcon>
        </Menu.Target>

        <Menu.Dropdown>
          {hasAccessOverview && (
            <>
              <Menu.Item
                onClick={openAccess}
                leftSection={<IconShieldSearch size={16} />}
              >
                {t("View access")}
              </Menu.Item>

              <Menu.Divider />
            </>
          )}

          <Menu.Item
            onClick={openDeactivateModal}
            leftSection={
              isDeactivated ? (
                <IconUserCheck size={16} />
              ) : (
                <IconUserOff size={16} />
              )
            }
            disabled={!isAdmin}
          >
            {isDeactivated ? t("Activate member") : t("Deactivate member")}
          </Menu.Item>

          <Menu.Divider />

          <Menu.Item
            c="red"
            onClick={openDeleteModal}
            leftSection={<IconTrash size={16} />}
            disabled={!isAdmin}
          >
            {t("Delete member")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>

      {hasAccessOverview && accessOpened && (
        <MemberAccessModal
          opened={accessOpened}
          onClose={closeAccess}
          member={{ id: userId, name, email, avatarUrl, role, deactivatedAt }}
        />
      )}
    </>
  );
}
