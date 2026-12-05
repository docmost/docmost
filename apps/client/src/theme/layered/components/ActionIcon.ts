import { ActionIcon } from "@mantine/core";
import cx from "clsx";
import {
  layeredButtonColors,
  layeredButtonRole,
  layeredControlRadius,
  type LayeredButtonRole,
} from "../button-colors";
import classes from "./ActionIcon.module.css";

// Roles with shadows in the module.
const ROLE_CLASSES: Partial<Record<LayeredButtonRole, string>> = {
  primary: classes.primary,
  secondary: classes.secondary,
};

// The 32px default size is a class, never an inline --ai-size, so size props and feature rules keep winning.
export const layeredActionIcon = ActionIcon.extend({
  classNames: (theme, props) => {
    if (props.unstyled) return {};
    const role = layeredButtonRole({ theme, variant: props.variant, color: props.color });
    // Numeric sizes count as set: Mantine sets them inline.
    const defaultSize = props.size === undefined;
    return { root: cx(classes.root, defaultSize && classes.defaultSize, role && ROLE_CLASSES[role]) };
  },
  vars: (theme, props) => {
    const colors = layeredButtonColors({ theme, variant: props.variant, color: props.color }, "icon");
    return {
      root: {
        "--ai-radius": layeredControlRadius(props.radius),
        "--ai-bg": colors.background,
        "--ai-hover": colors.hover,
        "--ai-color": colors.color,
        "--ai-bd": colors.border,
      },
    };
  },
});
