import { SegmentedControl } from "@mantine/core";
import cx from "clsx";
import { isDocmostCompactSize } from "./Combobox";
import classes from "./SegmentedControl.module.css";

// The selected item's shadow; Mantine's dark rule draws none, and a color prop keeps its flat colored indicator.
export const DOCMOST_SEGMENT_SHADOW = "var(--docmost-shadow-selected, var(--mantine-shadow-xs))";

// Radius 9 track with radius 6 items unless a radius prop is set, then Mantine derives the items from it.
export const segmentedControlTheme = SegmentedControl.extend({
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    const itemRadius = props.radius === undefined && classes.itemRadius;
    return {
      root: cx(classes.root, isDocmostCompactSize(props.size) && classes.compact),
      indicator: cx(classes.indicator, itemRadius),
      label: cx(classes.label, itemRadius),
    };
  },
  // 28px items with 13px text at xs, sm and unsized; md and up keep Mantine's padding and font size.
  vars: (_theme, props) => {
    const compact = isDocmostCompactSize(props.size);
    return {
      root: {
        "--sc-radius": props.radius === undefined ? "var(--docmost-radius-track)" : undefined,
        "--sc-shadow": props.color ? undefined : DOCMOST_SEGMENT_SHADOW,
        "--sc-padding": compact ? "0 var(--docmost-segmented-item-padding-x)" : undefined,
        "--sc-font-size": compact ? "var(--docmost-label-size)" : undefined,
      },
    };
  },
});
