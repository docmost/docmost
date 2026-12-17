import type { MantineThemeOverride } from "@mantine/core";
import { actionIconTheme } from "./ActionIcon";
import { buttonTheme } from "./Button";
import { checkboxTheme, checkboxIndicatorTheme } from "./Checkbox";
import { closeButtonTheme } from "./CloseButton";
import {
  autocompleteTheme,
  comboboxTheme,
  comboboxChevronTheme,
  multiSelectTheme,
  selectTheme,
  tagsInputTheme,
} from "./Combobox";
import { inputTheme, inputPlaceholderTheme } from "./Input";
import { inputWrapperTheme } from "./InputWrapper";
import { menuTheme } from "./Menu";
import { modalTheme } from "./Modal";
import { notificationTheme } from "./Notification";
import { numberInputTheme } from "./NumberInput";
import { paperTheme } from "./Paper";
import { hoverCardTheme, popoverTheme } from "./Popover";
import { segmentedControlTheme } from "./SegmentedControl";
import { switchTheme } from "./Switch";
import { tableTheme } from "./Table";
import { tabsTheme } from "./Tabs";
import { titleTheme } from "./Title";
import { tooltipTheme } from "./Tooltip";

// One Component.extend per restyled component, each with its own CSS module.
export const docmostComponents: NonNullable<MantineThemeOverride["components"]> = {
  ActionIcon: actionIconTheme,
  Autocomplete: autocompleteTheme,
  Button: buttonTheme,
  Checkbox: checkboxTheme,
  CheckboxIndicator: checkboxIndicatorTheme,
  CloseButton: closeButtonTheme,
  Combobox: comboboxTheme,
  ComboboxChevron: comboboxChevronTheme,
  HoverCard: hoverCardTheme,
  Input: inputTheme,
  InputPlaceholder: inputPlaceholderTheme,
  InputWrapper: inputWrapperTheme,
  Menu: menuTheme,
  Modal: modalTheme,
  MultiSelect: multiSelectTheme,
  Notification: notificationTheme,
  NumberInput: numberInputTheme,
  Paper: paperTheme,
  Popover: popoverTheme,
  SegmentedControl: segmentedControlTheme,
  Select: selectTheme,
  Switch: switchTheme,
  Table: tableTheme,
  Tabs: tabsTheme,
  TagsInput: tagsInputTheme,
  Title: titleTheme,
  Tooltip: tooltipTheme,
};
