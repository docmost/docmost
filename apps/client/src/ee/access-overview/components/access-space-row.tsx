import { Badge, Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { AvatarIconType } from "@/features/attachments/types/attachment.types";
import { getSpaceRoleLabel } from "@/features/space/types/space-role-data";
import { IAccessSpace } from "@/ee/access-overview/types/access-overview.types";
import classes from "./access-overview.module.css";

type AccessSpaceRowProps = {
  space: IAccessSpace;
  description?: string;
};

export function AccessSpaceRow({ space, description }: AccessSpaceRowProps) {
  const { t } = useTranslation();
  const roleLabel = getSpaceRoleLabel(space.role);

  return (
    <div className={classes.row}>
      <CustomAvatar
        name={space.name}
        avatarUrl={space.logo ?? undefined}
        type={AvatarIconType.SPACE_ICON}
        color="initials"
        variant="filled"
        size={28}
      />
      <div className={classes.rowBody}>
        <Group gap={6} wrap="nowrap">
          <span className={classes.rowName}>{space.name}</span>
          {space.isPersonal && (
            <Badge variant="light" color="gray" size="sm">
              {t("Personal space")}
            </Badge>
          )}
          {space.archivedAt && (
            <Badge variant="light" color="gray" size="sm">
              {t("Archived")}
            </Badge>
          )}
        </Group>
        {description && (
          <Text fz="xs" c="dimmed" lineClamp={1}>
            {description}
          </Text>
        )}
      </div>
      {roleLabel && (
        <Badge variant="light" className={classes.rowEnd}>
          {t(roleLabel)}
        </Badge>
      )}
    </div>
  );
}
