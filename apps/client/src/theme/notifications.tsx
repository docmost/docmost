import { notificationsStore, updateNotificationsState } from "@mantine/notifications";
import type { NotificationData, NotificationsProps, NotificationsStore } from "@mantine/notifications";
import { DocmostNotification } from "./docmost-notification";
import { notificationTone } from "./notification-tone";
import classes from "./notifications.module.css";

// Spread on Notifications so every call keeps its own options.
export const docmostNotificationsProps = {
  renderNotification: (data) => <DocmostNotification data={data} />,
  // Matches the 400px snackbar cap so a wrapping snackbar fills its item and stays centered.
  containerWidth: 400,
  classNames: { root: classes.root, notification: classes.notification },
} satisfies Partial<NotificationsProps>;

// An error with no timer of its own stays until closed; anything else comes back unchanged.
export function holdError(data: NotificationData): NotificationData {
  if (data.autoClose !== undefined || notificationTone(data.color) !== "error") return data;
  return { ...data, autoClose: false };
}

// Holds every error the store shows, queues or updates; returns the unsubscribe.
export function keepErrorsOpen(store: NotificationsStore = notificationsStore): () => void {
  return store.subscribe((state) => {
    if ([...state.notifications, ...state.queue].every((item) => holdError(item) === item)) return;
    updateNotificationsState(store, (items) => items.map(holdError));
  });
}
