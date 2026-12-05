import type { MantineThemeOverride } from "@mantine/core";
import { layeredActionIcon } from "./ActionIcon";
import { layeredButton } from "./Button";
import { layeredCloseButton } from "./CloseButton";
import { layeredTitle } from "./Title";

// One Component.extend per migrated component, each with its own CSS module.
export const layeredComponents: NonNullable<MantineThemeOverride["components"]> = {
  ActionIcon: layeredActionIcon,
  Button: layeredButton,
  CloseButton: layeredCloseButton,
  Title: layeredTitle,
};
