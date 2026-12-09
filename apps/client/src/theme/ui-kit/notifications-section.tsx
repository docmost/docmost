import { Button, Group } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { NotificationData } from "@mantine/notifications";
import { IconCheck } from "@tabler/icons-react";
import { DocmostNotification } from "../docmost-notification";
import { holdError } from "../notifications";
import { KitGroup, KitSection, StateGrid } from "./kit-primitives";
import classes from "./ui-kit.module.css";

const PERSISTENT_TEXT = "Local saving is unavailable. Keep this tab open until your changes sync.";
const LONG_PATH = "Upload failed: /exports/2026/quarterly-planning/attachments/final-design-review-notes-v12-revised.pdf";

const SNACKBARS: Record<string, NotificationData> = {
  default: { id: "kit-snackbar-default", message: "Link copied" },
  error: { id: "kit-snackbar-error", color: "red", message: "Failed to move page" },
  persistent: { id: "kit-snackbar-persistent", color: "yellow", autoClose: false, message: PERSISTENT_TEXT },
  neutral: { id: "kit-snackbar-neutral", color: "gray", message: "This space was deleted" },
  long: { id: "kit-snackbar-long", color: "red", message: LONG_PATH },
};

const CARDS: Record<string, NotificationData> = {
  done: {
    id: "kit-card-done",
    color: "teal",
    title: "Import complete",
    message: "12 pages were imported.",
    icon: <IconCheck size={18} />,
  },
  error: {
    id: "kit-card-error",
    color: "red",
    title: "Import failed",
    message: "The file could not be read. Check the format and try again.",
  },
  loading: {
    id: "kit-card-loading",
    loading: true,
    autoClose: false,
    title: "Importing pages",
    message: "This can take a minute.",
  },
};

// Fresh ids so repeated clicks stack instead of being ignored.
function fire(data: NotificationData) {
  notifications.show({ ...data, id: undefined });
}

function fireLoadingThenDone() {
  const id = notifications.show({ ...CARDS.loading, id: undefined, withCloseButton: false });
  setTimeout(() => {
    notifications.update({
      id,
      loading: false,
      color: "teal",
      title: "Import complete",
      message: "12 pages were imported.",
      icon: <IconCheck size={18} />,
      autoClose: 4000,
      withCloseButton: true,
    });
  }, 2000);
}

export function NotificationsSection() {
  return (
    <KitSection id="notifications" title="Notifications">
      <KitGroup
        title="Snackbars"
        description="Untitled notifications: as wide as their text up to 400px. No color means success and gets the tick, red and yellow get their own icon, gray gets none. Errors stay open until closed, and a close button shows only when a snackbar stays open."
      >
        <div className={classes.noticeStack}>
          {Object.entries(SNACKBARS).map(([key, data]) => (
            <DocmostNotification key={key} data={holdError(data)} />
          ))}
        </div>
      </KitGroup>

      <KitGroup
        title="Close button"
        description="The persistent snackbar's close button at rest, on hover and with keyboard focus."
      >
        <StateGrid
          cells={[
            { label: "Rest", node: <DocmostNotification data={SNACKBARS.persistent} /> },
            { label: "Hover", force: "hover", node: <DocmostNotification data={SNACKBARS.persistent} /> },
            { label: "Keyboard focus", force: "focus", node: <DocmostNotification data={SNACKBARS.persistent} /> },
          ]}
        />
      </KitGroup>

      <KitGroup title="Cards" description="Titled notifications keep a 400px card with the same surface and no bar.">
        <div className={classes.noticeStack}>
          {Object.entries(CARDS).map(([key, data]) => (
            <DocmostNotification key={key} data={holdError(data)} />
          ))}
        </div>
      </KitGroup>

      <KitGroup
        title="Live"
        description="Real notifications through notifications.show, stacked at the bottom of the screen."
      >
        <Group gap="sm">
          <Button variant="default" onClick={() => fire(SNACKBARS.default)}>
            Default snackbar
          </Button>
          <Button variant="default" onClick={() => fire(SNACKBARS.error)}>
            Error snackbar
          </Button>
          <Button variant="default" onClick={() => fire(SNACKBARS.persistent)}>
            Persistent snackbar
          </Button>
          <Button variant="default" onClick={() => fire(SNACKBARS.neutral)}>
            Neutral snackbar
          </Button>
          <Button variant="default" onClick={() => fire(SNACKBARS.long)}>
            Long unbroken error
          </Button>
          <Button variant="default" onClick={() => fire(CARDS.done)}>
            Titled card
          </Button>
          <Button variant="default" onClick={fireLoadingThenDone}>
            Loading card, done after 2 s
          </Button>
        </Group>
      </KitGroup>
    </KitSection>
  );
}
