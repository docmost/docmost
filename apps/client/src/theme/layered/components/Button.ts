import { Button } from "@mantine/core";
import cx from "clsx";
import {
  layeredButtonColors,
  layeredButtonRole,
  layeredButtonSize,
  layeredControlRadius,
  type LayeredButtonRole,
} from "../button-colors";
import classes from "./Button.module.css";

// Roles with rules in the module: shadows, and the neutral ghost's section icon color.
const ROLE_CLASSES: Partial<Record<LayeredButtonRole, string>> = {
  primary: classes.primary,
  secondary: classes.secondary,
  ghost: classes.ghost,
};

export const layeredButton = Button.extend({
  classNames: (theme, props) => {
    if (props.unstyled) return {};
    const role = layeredButtonRole({ theme, variant: props.variant, color: props.color });
    return { root: cx(classes.root, role && ROLE_CLASSES[role]), section: classes.section };
  },
  vars: (theme, props) => {
    const colors = layeredButtonColors({ theme, variant: props.variant, color: props.color }, "button");
    return {
      root: {
        "--button-radius": layeredControlRadius(props.radius),
        ...layeredButtonSize(props.size),
        "--button-bg": colors.background,
        "--button-hover": colors.hover,
        "--button-color": colors.color,
        "--button-bd": colors.border,
      },
    };
  },
});
