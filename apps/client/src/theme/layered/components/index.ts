import type { MantineThemeOverride } from "@mantine/core";
import { layeredActionIcon } from "./ActionIcon";
import { layeredButton } from "./Button";
import { layeredCloseButton } from "./CloseButton";
import { layeredInput, layeredInputPlaceholder } from "./Input";
import { layeredInputWrapper } from "./InputWrapper";
import { layeredNumberInput } from "./NumberInput";
import { layeredTitle } from "./Title";

// One Component.extend per migrated component, each with its own CSS module.
export const layeredComponents: NonNullable<MantineThemeOverride["components"]> = {
  ActionIcon: layeredActionIcon,
  Button: layeredButton,
  CloseButton: layeredCloseButton,
  Input: layeredInput,
  InputPlaceholder: layeredInputPlaceholder,
  InputWrapper: layeredInputWrapper,
  NumberInput: layeredNumberInput,
  Title: layeredTitle,
};
