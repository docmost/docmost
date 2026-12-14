import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { NotificationProps } from "@mantine/core";
import { docmostComponents } from "./index";
import { notificationTheme } from "./Notification";
import classes from "./Notification.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const classNames = (props: NotificationProps) => notificationTheme.classNames(theme, props, undefined);

describe("notificationTheme", () => {
  it("sets no vars, so a radius or color prop still wins", () => {
    expect(notificationTheme.vars).toBeUndefined();
  });

  it("classes every part, and none when unstyled", () => {
    expect(classNames({})).toEqual({
      root: classes.root,
      icon: classes.icon,
      loader: classes.loader,
      body: classes.body,
      title: classes.title,
      description: classes.description,
      closeButton: classes.closeButton,
    });
    expect(classNames({ unstyled: true })).toEqual({});
  });

  it("is registered under Notification", () => {
    expect(docmostComponents.Notification).toBe(notificationTheme);
  });
});
