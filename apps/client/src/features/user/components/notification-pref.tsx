import { userAtom } from "@/features/user/atoms/current-user-atom.ts";
import { updateUser } from "@/features/user/services/user-service.ts";
import { IUser, IUserSettings } from "@/features/user/types/user.types.ts";
import { Divider, Title } from "@mantine/core";
import { useAtom } from "jotai";
import React, { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { SettingsSwitchRow } from "@/components/ui/settings-switch-row";

type NotificationKey = keyof NonNullable<IUserSettings["notifications"]>;

const notificationItems: {
  key: NotificationKey;
  dtoField: keyof IUser;
  label: string;
  description: string;
}[] = [
  {
    key: "page.updated",
    dtoField: "notificationPageUpdates",
    label: "Page updates",
    description: "Get notified when pages you watch are updated.",
  },
  {
    key: "page.userMention",
    dtoField: "notificationPageUserMention",
    label: "Page mentions",
    description: "Get notified when someone mentions you on a page.",
  },
  {
    key: "comment.userMention",
    dtoField: "notificationCommentUserMention",
    label: "Comment mentions",
    description: "Get notified when someone mentions you in a comment.",
  },
  {
    key: "comment.created",
    dtoField: "notificationCommentCreated",
    label: "New comments",
    description:
      "Get notified about new comments on threads you participate in.",
  },
  {
    key: "comment.resolved",
    dtoField: "notificationCommentResolved",
    label: "Resolved comments",
    description: "Get notified when your comment is resolved.",
  },
];

function NotificationToggle({
  settingKey,
  dtoField,
  label,
  description,
}: {
  settingKey: NotificationKey;
  dtoField: keyof IUser;
  label: string;
  description: string;
}) {
  const { t } = useTranslation();
  const [user, setUser] = useAtom(userAtom);
  const [checked, setChecked] = useState(
    user.settings?.notifications?.[settingKey] !== false,
  );

  const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.checked;
    setChecked(value);
    try {
      const updatedUser = await updateUser({ [dtoField]: value } as any);
      setUser(updatedUser);
      notifications.show({ message: t("Updated successfully") });
    } catch {
      setChecked(!value);
    }
  };

  return (
    <SettingsSwitchRow
      label={t(label)}
      description={t(description)}
      checked={checked}
      onChange={handleChange}
    />
  );
}

export default function NotificationPref() {
  const { t } = useTranslation();

  return (
    <div>
      <Title order={2} size="h5" mb="lg">{t("Email notifications")}</Title>

      {notificationItems.map((item, index) => (
        <Fragment key={item.key}>
          {index > 0 && <Divider my="lg" />}
          <NotificationToggle
            settingKey={item.key}
            dtoField={item.dtoField}
            label={item.label}
            description={item.description}
          />
        </Fragment>
      ))}
    </div>
  );
}
