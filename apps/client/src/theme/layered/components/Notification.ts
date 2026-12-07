import { Notification } from "@mantine/core";
import classes from "./Notification.module.css";

export const layeredNotification = Notification.extend({
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    return {
      root: classes.root,
      icon: classes.icon,
      loader: classes.loader,
      body: classes.body,
      title: classes.title,
      description: classes.description,
      closeButton: classes.closeButton,
    };
  },
});
