import { Checkbox, CheckboxIndicator, getThemeColor } from "@mantine/core";
import type { MantineColor, MantineTheme } from "@mantine/core";
import cx from "clsx";
import { lyColorVar } from "../css-variables";
import classes from "./Checkbox.module.css";

const LAYERED_RADIUS = "var(--ly-radius-checkbox)";

// Checkbox and Switch get the Layered dimensions at xs, sm and unsized; md and up keep Mantine's.
export function isLayeredToggleSize(size: string | number | undefined) {
  return size === undefined || size === "xs" || size === "sm";
}

// Props shared by Checkbox and Checkbox.Indicator.
type LayeredCheckboxProps = { color?: MantineColor; variant?: string; size?: string | number };

// Accent fill when checked; a color prop or the outline and light variants keep Mantine's color.
function layeredCheckboxVars(theme: MantineTheme, { color, variant, size }: LayeredCheckboxProps) {
  const filled = variant === undefined || variant === "filled";
  return {
    "--checkbox-size": isLayeredToggleSize(size) ? "var(--ly-checkbox-size)" : undefined,
    "--checkbox-color": filled && !color ? lyColorVar("accent", getThemeColor(undefined, theme)) : undefined,
  };
}

// The radius is a default prop, so a radius prop still wins; Mantine sets it inline as --checkbox-radius.
export const layeredCheckbox = Checkbox.extend({
  defaultProps: { radius: LAYERED_RADIUS },
  classNames: (_theme, props) =>
    props.unstyled
      ? {}
      : {
          root: cx(classes.root, isLayeredToggleSize(props.size) && classes.compact),
          inner: classes.inner,
          input: classes.input,
          icon: classes.icon,
          label: classes.label,
        },
  vars: (theme, props) => ({ root: layeredCheckboxVars(theme, props) }),
});

// Checkbox.Indicator, the box drawn inside Checkbox.Card.
export const layeredCheckboxIndicator = CheckboxIndicator.extend({
  defaultProps: { radius: LAYERED_RADIUS },
  classNames: (_theme, props) =>
    props.unstyled ? {} : { indicator: classes.indicator, icon: classes.indicatorIcon },
  vars: (theme, props) => ({ indicator: layeredCheckboxVars(theme, props) }),
});
