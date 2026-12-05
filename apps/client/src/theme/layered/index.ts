import type { MantineThemeOverride } from "@mantine/core";
import { layeredComponents } from "./components";
import { layeredVariantColorResolver } from "./variant-colors";

export const layeredThemeOverride: MantineThemeOverride = {
  variantColorResolver: layeredVariantColorResolver,
  components: layeredComponents,
};

export { withLayeredCssVariables } from "./css-variables";
export * from "./tokens";
