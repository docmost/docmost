import type { NotificationsProps } from "@mantine/notifications";
import { DocmostNotification } from "./docmost-notification";
import classes from "./notifications.module.css";

// Spread on Notifications so every call keeps its own options.
export const docmostNotificationsProps = {
  renderNotification: (data) => <DocmostNotification data={data} />,
  // Matches the 400px snackbar cap so a wrapping snackbar fills its item and stays centered.
  containerWidth: 400,
  classNames: { root: classes.root, notification: classes.notification },
} satisfies Partial<NotificationsProps>;
