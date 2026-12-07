import type { NotificationsProps } from "@mantine/notifications";
import { LayeredNotification } from "./layered-notification";
import classes from "./notifications.module.css";

// Spread on Notifications so every call keeps its own options.
export const layeredNotificationsProps = {
  renderNotification: (data) => <LayeredNotification data={data} />,
  // Matches the 400px snackbar cap so a wrapping snackbar fills its item and stays centered.
  containerWidth: 400,
  classNames: { root: classes.root, notification: classes.notification },
} satisfies Partial<NotificationsProps>;
