import { CloseButton } from "@mantine/core";
import cx from "clsx";
import { layeredControlRadius } from "../button-colors";
import classes from "./CloseButton.module.css";

// Input clear buttons use their own theme name (InputClearButton), so this skips them.
export const layeredCloseButton = CloseButton.extend({
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    // Subtle is Mantine's default variant; the module keeps overlay close buttons at their size.
    const defaultSize = props.size === undefined && (props.variant || "subtle") === "subtle";
    return { root: cx(classes.root, defaultSize && classes.defaultSize) };
  },
  vars: (_theme, props) => ({
    root: { "--cb-radius": layeredControlRadius(props.radius) },
  }),
});
