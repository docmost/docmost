import type { MantineColor } from "@mantine/core";
import { IconAlertCircle, IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react";

export type NotificationTone = "error" | "warning" | "success";

const TONE_BY_COLOR: Record<string, NotificationTone> = {
  red: "error",
  yellow: "warning",
  orange: "warning",
  green: "success",
  teal: "success",
};

export const NOTIFICATION_TONE_ICONS: Record<NotificationTone, typeof IconAlertCircle> = {
  error: IconAlertCircle,
  warning: IconAlertTriangle,
  success: IconCircleCheck,
};

// Tone comes from the color name; a shade ("red.7") is ignored.
export function notificationTone(color: MantineColor | undefined): NotificationTone | undefined {
  if (!color) return undefined;
  return TONE_BY_COLOR[color.split(".")[0]];
}
