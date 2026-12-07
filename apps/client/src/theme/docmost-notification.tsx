import { Notification } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { NotificationData } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { NOTIFICATION_TONE_ICONS, notificationTone } from "./notification-tone";
import { docmostIcon } from "./tokens";

// Mantine's default path drops autoClose, so the close button rule needs this renderer.
export function DocmostNotification({ data }: { data: NotificationData }) {
  const { t } = useTranslation();
  const hasTitle = Boolean(data.title);
  // A call with no color is a success message and gets the tick; a loading one keeps the theme color.
  const color = data.color ?? (data.loading ? undefined : "teal");
  const tone = notificationTone(color);
  const ToneIcon = tone ? NOTIFICATION_TONE_ICONS[tone] : undefined;

  return (
    <Notification
      role="none"
      mod={{ shape: hasTitle ? "card" : "snackbar", tone }}
      title={data.title}
      color={color}
      radius={data.radius}
      withBorder={data.withBorder}
      loading={data.loading}
      icon={data.icon ?? (ToneIcon && <ToneIcon size={docmostIcon.size} stroke={docmostIcon.stroke} />)}
      withCloseButton={data.allowClose !== false && (data.withCloseButton ?? (hasTitle || data.autoClose === false))}
      closeButtonProps={{ size: 24, "aria-label": t("Close"), ...data.closeButtonProps }}
      loaderProps={{ size: 16, ...data.loaderProps }}
      onClose={() => {
        if (data.id) notifications.hide(data.id);
      }}
    >
      {data.message}
    </Notification>
  );
}
