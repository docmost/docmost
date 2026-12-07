import { Checkbox, CheckboxIndicator, getThemeColor } from "@mantine/core";
import type { MantineColor, MantineTheme } from "@mantine/core";
import cx from "clsx";
import { docmostColorVar } from "../css-variables";
import classes from "./Checkbox.module.css";

const DOCMOST_RADIUS = "var(--docmost-radius-checkbox)";

// Checkbox and Switch get the Docmost dimensions at xs, sm and unsized; md and up keep Mantine's.
export function isDocmostToggleSize(size: string | number | undefined) {
  return size === undefined || size === "xs" || size === "sm";
}

// Props shared by Checkbox and Checkbox.Indicator.
type DocmostCheckboxProps = { color?: MantineColor; variant?: string; size?: string | number };

// Accent fill when checked; a color prop or the outline and light variants keep Mantine's color.
function docmostCheckboxVars(theme: MantineTheme, { color, variant, size }: DocmostCheckboxProps) {
  const filled = variant === undefined || variant === "filled";
  return {
    "--checkbox-size": isDocmostToggleSize(size) ? "var(--docmost-checkbox-size)" : undefined,
    "--checkbox-color": filled && !color ? docmostColorVar("accent", getThemeColor(undefined, theme)) : undefined,
  };
}

// The radius is a default prop, so a radius prop still wins; Mantine sets it inline as --checkbox-radius.
export const checkboxTheme = Checkbox.extend({
  defaultProps: { radius: DOCMOST_RADIUS },
  classNames: (_theme, props) =>
    props.unstyled
      ? {}
      : {
          root: cx(classes.root, isDocmostToggleSize(props.size) && classes.compact),
          inner: classes.inner,
          input: classes.input,
          icon: classes.icon,
          label: classes.label,
        },
  vars: (theme, props) => ({ root: docmostCheckboxVars(theme, props) }),
});

// Checkbox.Indicator, the box drawn inside Checkbox.Card.
export const checkboxIndicatorTheme = CheckboxIndicator.extend({
  defaultProps: { radius: DOCMOST_RADIUS },
  classNames: (_theme, props) =>
    props.unstyled ? {} : { indicator: classes.indicator, icon: classes.indicatorIcon },
  vars: (theme, props) => ({ indicator: docmostCheckboxVars(theme, props) }),
});
