import { MantineProvider } from "@mantine/core";
import {
  Notifications,
  createNotificationsStore,
  notifications,
  notificationsStore,
  showNotification,
  updateNotification,
} from "@mantine/notifications";
import type { NotificationData } from "@mantine/notifications";
import { IconCheck } from "@tabler/icons-react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { docmostNotificationsProps, holdError, keepErrorsOpen } from "./notifications";
import classes from "./notifications.module.css";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
beforeEach(() => {
  render(
    <MantineProvider env="test">
      <Notifications {...docmostNotificationsProps} transitionDuration={0} />
    </MantineProvider>,
  );
});
afterEach(() => {
  act(() => notifications.clean());
  cleanup();
});
afterAll(() => vi.unstubAllGlobals());

const show = (data: NotificationData) =>
  act(() => {
    notifications.show(data);
  });
const update = (data: NotificationData & { id: string }) =>
  act(() => {
    notifications.update(data);
  });
const alertWith = (text: string) => screen.getByText(text).closest('[role="alert"]') as HTMLElement;
const rootOf = (alert: HTMLElement) => alert.querySelector(".mantine-Notification-root") as HTMLElement;

describe("docmostNotificationsProps", () => {
  it("draws an untitled notification as a snackbar with no close button", () => {
    show({ message: "Link copied" });
    expect(rootOf(alertWith("Link copied")).dataset.shape).toBe("snackbar");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("gives a persistent snackbar a close button that hides it", async () => {
    show({ message: "Local saving is unavailable.", color: "yellow", autoClose: false });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("Local saving is unavailable.")).toBeNull());
  });

  it("gives a titled notification a close button by default", () => {
    show({ title: "Export ready", message: "Your export is ready." });
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("lets an explicit withCloseButton or allowClose win", () => {
    show({ message: "a", autoClose: false, withCloseButton: false });
    show({ message: "b", withCloseButton: true });
    show({ title: "T", message: "c", allowClose: false });
    expect(within(alertWith("a")).queryByRole("button")).toBeNull();
    expect(within(alertWith("b")).getByRole("button", { name: "Close" })).toBeTruthy();
    expect(within(alertWith("c")).queryByRole("button")).toBeNull();
  });

  it("adds a tone icon by color, keeps a call's own icon, and adds none for other colors", () => {
    show({ message: "e", color: "red" });
    show({ message: "w", color: "yellow" });
    show({ message: "s", color: "teal" });
    show({ message: "o", color: "teal", icon: <IconCheck size={18} /> });
    show({ message: "g", color: "gray" });
    expect(rootOf(alertWith("e")).dataset.tone).toBe("error");
    expect(alertWith("e").querySelector(".tabler-icon-alert-circle")).not.toBeNull();
    expect(alertWith("w").querySelector(".tabler-icon-alert-triangle")).not.toBeNull();
    expect(alertWith("s").querySelector(".tabler-icon-circle-check")).not.toBeNull();
    expect(alertWith("o").querySelector(".tabler-icon-check")).not.toBeNull();
    expect(alertWith("o").querySelector(".tabler-icon-circle-check")).toBeNull();
    expect(rootOf(alertWith("g")).dataset.tone).toBeUndefined();
    expect(alertWith("g").querySelector(".mantine-Notification-icon")).toBeNull();
  });

  it("gives a notification with no color the success tick", () => {
    show({ message: "Updated successfully" });
    expect(rootOf(alertWith("Updated successfully")).dataset.tone).toBe("success");
    expect(alertWith("Updated successfully").querySelector(".tabler-icon-circle-check")).not.toBeNull();
  });

  it("keeps the loader, not the tick, on a loading notification with no color", () => {
    show({ message: "Importing", loading: true, autoClose: false });
    expect(rootOf(alertWith("Importing")).dataset.tone).toBeUndefined();
    expect(alertWith("Importing").querySelector(".mantine-Notification-loader")).not.toBeNull();
    expect(alertWith("Importing").querySelector(".tabler-icon-circle-check")).toBeNull();
  });

  it("keeps a titled loading notification a card through its update", () => {
    show({ id: "import", title: "Importing pages", message: "Working", loading: true, autoClose: false, withCloseButton: true });
    expect(rootOf(alertWith("Working")).dataset.shape).toBe("card");
    expect(alertWith("Working").querySelector(".mantine-Notification-loader")).not.toBeNull();
    update({ id: "import", title: "Import complete", message: "Done", color: "teal", loading: false, autoClose: false, withCloseButton: true });
    expect(rootOf(alertWith("Done")).dataset.shape).toBe("card");
    expect(alertWith("Done").querySelector(".mantine-Notification-loader")).toBeNull();
    expect(within(alertWith("Done")).getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("exposes exactly one alert per notification", () => {
    show({ message: "Link copied" });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("fires a call's own onClose once", async () => {
    const onClose = vi.fn();
    show({ message: "x", autoClose: false, onClose });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("x")).toBeNull());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("classes the container and each item", () => {
    expect(docmostNotificationsProps.classNames).toEqual({ root: classes.root, notification: classes.notification });
    show({ message: "Link copied" });
    expect(alertWith("Link copied").classList.contains(classes.notification)).toBe(true);
  });
});

describe("holdError", () => {
  it("keeps an error with no timer of its own open", () => {
    expect(holdError({ message: "Failed to move page", color: "red" }).autoClose).toBe(false);
    expect(holdError({ message: "Failed to move page", color: "red.7" }).autoClose).toBe(false);
  });

  it("leaves an error's own timer and every other tone alone", () => {
    const kept: NotificationData[] = [
      { message: "a", color: "red", autoClose: 8000 },
      { message: "b", color: "red", autoClose: true },
      { message: "c" },
      { message: "d", color: "teal" },
      { message: "e", color: "yellow" },
      { message: "f", color: "gray" },
    ];
    for (const data of kept) expect(holdError(data)).toBe(data);
  });
});

describe("keepErrorsOpen", () => {
  it("holds errors as they are shown, queued or updated, until unsubscribed", () => {
    const store = createNotificationsStore();
    store.setState({ ...store.getState(), limit: 1 });
    const stop = keepErrorsOpen(store);
    const item = (id: string) => [...store.getState().notifications, ...store.getState().queue].find((n) => n.id === id);

    showNotification({ id: "copied", message: "Link copied" }, store);
    showNotification({ id: "move", message: "Failed to move page", color: "red" }, store);
    showNotification({ id: "save", message: "Saving", color: "teal" }, store);
    updateNotification({ id: "save", message: "Failed to save", color: "red", autoClose: undefined }, store);
    expect(store.getState().queue.map((n) => n.id)).toEqual(["move", "save"]);
    expect(item("copied")?.autoClose).toBeUndefined();
    expect(item("move")?.autoClose).toBe(false);
    expect(item("save")?.autoClose).toBe(false);

    stop();
    showNotification({ id: "later", message: "Failed again", color: "red" }, store);
    expect(item("later")?.autoClose).toBeUndefined();
  });
});

describe("keepErrorsOpen on the app's notifications", () => {
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    stop = keepErrorsOpen();
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("keeps an error open past the timer that closes a success, with a close button", () => {
    show({ message: "Failed to move page", color: "red" });
    show({ message: "Link copied" });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(notificationsStore.getState().notifications.map((n) => n.message)).toEqual(["Failed to move page"]);
    expect(within(alertWith("Failed to move page")).getByRole("button", { name: "Close" })).toBeTruthy();
  });
});
