import { Autocomplete, Combobox, ComboboxChevron, MultiSelect, Select, TagsInput } from "@mantine/core";
import type { ComboboxProps } from "@mantine/core";
import cx from "clsx";
import { lySelectDropdownOffset } from "../tokens";
import classes from "./Combobox.module.css";

// The popover shadow carries its own 1px ring, so dropdowns with it drop Mantine's border.
export const LAYERED_DROPDOWN_SHADOW = "var(--ly-shadow-popover, none)";

// So do the theme's xs to lg shadows, which are Layered shadows in light; xl and custom shadows keep the border.
const RING_SHADOWS = new Set<unknown>([LAYERED_DROPDOWN_SHADOW, "xs", "sm", "md", "lg"]);

type LayeredComboboxProps = Pick<ComboboxProps, "unstyled" | "shadow"> & { size?: ComboboxProps["size"] | number };

// Options get the 32px Layered geometry at xs and sm; larger sizes keep Mantine's.
export function isLayeredCompactSize(size: LayeredComboboxProps["size"]) {
  return size === undefined || size === "xs" || size === "sm";
}

// Dropdown parts shared by every select-like component; props are the Combobox's.
export function layeredComboboxClassNames({ unstyled, size, shadow }: LayeredComboboxProps) {
  if (unstyled) return {};
  const compact = isLayeredCompactSize(size);
  return {
    dropdown: cx(classes.dropdown, RING_SHADOWS.has(shadow) && classes.ringShadow),
    option: cx(classes.option, compact && classes.compactOption),
    groupLabel: cx(classes.groupLabel, compact && classes.compactGroupLabel),
    empty: cx(classes.empty, compact && classes.compactEmpty),
  };
}

// Select-like components pass their comboboxProps to Combobox, whose defaults merge per key.
export const layeredCombobox = Combobox.extend({
  defaultProps: {
    shadow: LAYERED_DROPDOWN_SHADOW,
    radius: "var(--ly-radius-panel)",
    offset: lySelectDropdownOffset,
  },
  // Custom comboboxes only; Select and the others style the dropdown under their own names.
  classNames: (_theme, props) =>
    props.unstyled ? {} : { ...layeredComboboxClassNames(props), search: classes.search },
});

export const layeredSelect = Select.extend({
  defaultProps: { checkIconPosition: "right" },
  classNames: (_theme, props) => layeredComboboxClassNames(props),
});

export const layeredMultiSelect = MultiSelect.extend({
  defaultProps: { checkIconPosition: "right" },
  classNames: (_theme, props) => (props.unstyled ? {} : { ...layeredComboboxClassNames(props), pill: classes.pill }),
});

export const layeredAutocomplete = Autocomplete.extend({
  classNames: (_theme, props) => layeredComboboxClassNames(props),
});

export const layeredTagsInput = TagsInput.extend({
  classNames: (_theme, props) => (props.unstyled ? {} : { ...layeredComboboxClassNames(props), pill: classes.pill }),
});

export const layeredComboboxChevron = ComboboxChevron.extend({
  classNames: (_theme, props) => (props.unstyled ? {} : { chevron: classes.chevron }),
});
