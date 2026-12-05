import type { ComponentPropsWithoutRef, ReactNode } from "react";
import cx from "clsx";
import classes from "./modal-footer.module.css";

export interface ModalFooterProps extends ComponentPropsWithoutRef<"div"> {
  // A destructive action on the left, such as Delete.
  leftSection?: ReactNode;
}

// The dialog's action bar, last in the modal body: it reaches the modal edges and stays at the bottom while the body
// scrolls. A plain container; the buttons keep their own type and handlers, so it works inside a form.
export function ModalFooter({ leftSection, className, children, ...others }: ModalFooterProps) {
  return (
    <div className={cx(classes.root, className)} {...others}>
      {leftSection && <div className={classes.left}>{leftSection}</div>}
      {children}
    </div>
  );
}
