import { SegmentedControl } from "@mantine/core";
import cx from "clsx";
import { isLayeredCompactSize } from "./Combobox";
import classes from "./SegmentedControl.module.css";

// The selected item's shadow; Mantine's dark rule draws none, and a color prop keeps its flat colored indicator.
export const LAYERED_SEGMENT_SHADOW = "var(--ly-shadow-selected, var(--mantine-shadow-xs))";

// Radius 9 track with radius 6 items unless a radius prop is set, then Mantine derives the items from it.
export const layeredSegmentedControl = SegmentedControl.extend({
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    const itemRadius = props.radius === undefined && classes.itemRadius;
    return {
      root: cx(classes.root, isLayeredCompactSize(props.size) && classes.compact),
      indicator: cx(classes.indicator, itemRadius),
      label: cx(classes.label, itemRadius),
    };
  },
  // 28px items with 13px text at xs, sm and unsized; md and up keep Mantine's padding and font size.
  vars: (_theme, props) => {
    const compact = isLayeredCompactSize(props.size);
    return {
      root: {
        "--sc-radius": props.radius === undefined ? "var(--ly-radius-track)" : undefined,
        "--sc-shadow": props.color ? undefined : LAYERED_SEGMENT_SHADOW,
        "--sc-padding": compact ? "0 var(--ly-segmented-item-padding-x)" : undefined,
        "--sc-font-size": compact ? "var(--ly-label-size)" : undefined,
      },
    };
  },
});
