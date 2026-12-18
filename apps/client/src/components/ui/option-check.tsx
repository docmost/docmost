import { CheckIcon } from "@mantine/core";
import cx from "clsx";
import classes from "./option-check.module.css";

// Marks the chosen item in a pick-one list or menu with the same check the theme's selects draw.
export function OptionCheck({ className }: { className?: string }) {
  return <CheckIcon className={cx(classes.check, className)} />;
}
