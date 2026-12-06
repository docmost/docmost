import { HoverCard, Popover } from "@mantine/core";
import type { MantineThemeComponent, PopoverProps } from "@mantine/core";
import { featureStyledParts, layeredPartClassNames } from "./feature-class-names";
import classes from "./Popover.module.css";

const POPOVER_PART_GROUPS = [["dropdown", "arrow"]] as const;

// Combobox renders its Popover under the Popover name, always without roles and kept mounted with display none.
export function isComboboxPopover(props: Pick<PopoverProps, "withRoles" | "keepMountedMode">) {
  return props.withRoles === false && props.keepMountedMode === "display-none";
}

// Select-like dropdowns keep the Combobox look.
// No default props here, since Menu, Combobox, HoverCard and MenuSub all read Popover defaults.
export const layeredPopover: MantineThemeComponent = Popover.extend({
  classNames: (theme, props, ctx) => {
    if (props.unstyled || isComboboxPopover(props)) return {};
    return layeredPartClassNames(POPOVER_PART_GROUPS, classes, featureStyledParts(theme, props, ctx));
  },
});

// HoverCard renders Popover under its own name, so it needs its own extend for the same look.
export const layeredHoverCard: MantineThemeComponent = HoverCard.extend({
  classNames: (theme, props, ctx) => {
    if (props.unstyled) return {};
    return layeredPartClassNames(POPOVER_PART_GROUPS, classes, featureStyledParts(theme, props, ctx));
  },
});
