import type { ReactNode } from "react";
import classes from "./modal-title.module.css";

export interface ModalTitleProps {
  children: ReactNode;
  // One line under the title, such as the item's name.
  caption?: ReactNode;
}

// Content for a Modal title (the `title` prop or Modal.Title). The caption is part of the dialog's heading.
export function ModalTitle({ children, caption }: ModalTitleProps) {
  return (
    <span className={classes.root}>
      <span className={classes.title}>{children}</span>
      {caption && <span className={classes.caption}>{caption}</span>}
    </span>
  );
}
