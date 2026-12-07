import type { MantineThemeOverride } from "@mantine/core";
import { layeredActionIcon } from "./ActionIcon";
import { layeredButton } from "./Button";
import { layeredCheckbox, layeredCheckboxIndicator } from "./Checkbox";
import { layeredCloseButton } from "./CloseButton";
import {
  layeredAutocomplete,
  layeredCombobox,
  layeredComboboxChevron,
  layeredMultiSelect,
  layeredSelect,
  layeredTagsInput,
} from "./Combobox";
import { layeredInput, layeredInputPlaceholder } from "./Input";
import { layeredInputWrapper } from "./InputWrapper";
import { layeredMenu } from "./Menu";
import { layeredModal } from "./Modal";
import { layeredNotification } from "./Notification";
import { layeredNumberInput } from "./NumberInput";
import { layeredPaper } from "./Paper";
import { layeredHoverCard, layeredPopover } from "./Popover";
import { layeredSegmentedControl } from "./SegmentedControl";
import { layeredSwitch } from "./Switch";
import { layeredTable } from "./Table";
import { layeredTabs } from "./Tabs";
import { layeredTitle } from "./Title";

// One Component.extend per restyled component, each with its own CSS module.
export const layeredComponents: NonNullable<MantineThemeOverride["components"]> = {
  ActionIcon: layeredActionIcon,
  Autocomplete: layeredAutocomplete,
  Button: layeredButton,
  Checkbox: layeredCheckbox,
  CheckboxIndicator: layeredCheckboxIndicator,
  CloseButton: layeredCloseButton,
  Combobox: layeredCombobox,
  ComboboxChevron: layeredComboboxChevron,
  HoverCard: layeredHoverCard,
  Input: layeredInput,
  InputPlaceholder: layeredInputPlaceholder,
  InputWrapper: layeredInputWrapper,
  Menu: layeredMenu,
  Modal: layeredModal,
  MultiSelect: layeredMultiSelect,
  Notification: layeredNotification,
  NumberInput: layeredNumberInput,
  Paper: layeredPaper,
  Popover: layeredPopover,
  SegmentedControl: layeredSegmentedControl,
  Select: layeredSelect,
  Switch: layeredSwitch,
  Table: layeredTable,
  Tabs: layeredTabs,
  TagsInput: layeredTagsInput,
  Title: layeredTitle,
};
