import type { MantineThemeOverride } from "@mantine/core";
import { layeredTitle } from "./Title";

// One Component.extend per migrated component, each with its own CSS module.
export const layeredComponents: NonNullable<MantineThemeOverride["components"]> = {
  Title: layeredTitle,
};
