import { Autocomplete, Combobox, ComboboxChevron, MultiSelect, Select, TagsInput } from "@mantine/core";
import type { ComboboxProps } from "@mantine/core";
import cx from "clsx";
import { docmostSelectDropdownOffset } from "../tokens";
import classes from "./Combobox.module.css";

// The popover shadow carries its own 1px ring, so dropdowns with it drop Mantine's border.
export const DOCMOST_DROPDOWN_SHADOW = "var(--docmost-shadow-popover, none)";

// So do the theme's xs to lg shadows, which are Docmost shadows in light; xl and custom shadows keep the border.
const RING_SHADOWS = new Set<unknown>([DOCMOST_DROPDOWN_SHADOW, "xs", "sm", "md", "lg"]);

type DocmostComboboxProps = Pick<ComboboxProps, "unstyled" | "shadow"> & { size?: ComboboxProps["size"] | number };

// Options get the 32px Docmost geometry at xs and sm; larger sizes keep Mantine's.
export function isDocmostCompactSize(size: DocmostComboboxProps["size"]) {
  return size === undefined || size === "xs" || size === "sm";
}

// Dropdown parts shared by every select-like component; props are the Combobox's.
export function docmostComboboxClassNames({ unstyled, size, shadow }: DocmostComboboxProps) {
  if (unstyled) return {};
  const compact = isDocmostCompactSize(size);
  return {
    dropdown: cx(classes.dropdown, RING_SHADOWS.has(shadow) && classes.ringShadow),
    option: cx(classes.option, compact && classes.compactOption),
    groupLabel: cx(classes.groupLabel, compact && classes.compactGroupLabel),
    empty: cx(classes.empty, compact && classes.compactEmpty),
  };
}

// Select-like components pass their comboboxProps to Combobox, whose defaults merge per key.
export const comboboxTheme = Combobox.extend({
  defaultProps: {
    shadow: DOCMOST_DROPDOWN_SHADOW,
    radius: "var(--docmost-radius-panel)",
    offset: docmostSelectDropdownOffset,
  },
  // Custom comboboxes only; Select and the others style the dropdown under their own names.
  classNames: (_theme, props) =>
    props.unstyled ? {} : { ...docmostComboboxClassNames(props), search: classes.search },
});

export const selectTheme = Select.extend({
  defaultProps: { checkIconPosition: "right" },
  classNames: (_theme, props) => docmostComboboxClassNames(props),
});

export const multiSelectTheme = MultiSelect.extend({
  defaultProps: { checkIconPosition: "right" },
  classNames: (_theme, props) => (props.unstyled ? {} : { ...docmostComboboxClassNames(props), pill: classes.pill }),
});

export const autocompleteTheme = Autocomplete.extend({
  classNames: (_theme, props) => docmostComboboxClassNames(props),
});

export const tagsInputTheme = TagsInput.extend({
  classNames: (_theme, props) => (props.unstyled ? {} : { ...docmostComboboxClassNames(props), pill: classes.pill }),
});

export const comboboxChevronTheme = ComboboxChevron.extend({
  classNames: (_theme, props) => (props.unstyled ? {} : { chevron: classes.chevron }),
});
