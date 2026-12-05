import { Modal } from "@mantine/core";
import classes from "./Modal.module.css";

// Covers Modal and the composed Modal.Root parts. No default props: Spotlight renders Modal and would take them,
// while it reads classNames under its own theme name (Spotlight), so this module never reaches it.
export const layeredModal = Modal.extend({
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    return {
      root: classes.root,
      overlay: classes.overlay,
      content: classes.content,
      header: classes.header,
      title: classes.title,
      close: classes.close,
      body: classes.body,
    };
  },
});
