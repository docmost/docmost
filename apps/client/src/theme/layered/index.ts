import "@fontsource-variable/inter";
import "./global.css";
import type { MantineThemeOverride } from "@mantine/core";
import { layeredComponents } from "./components";
import { layeredHeadings } from "./components/Title";
import { lyFontStack } from "./tokens";
import { layeredVariantColorResolver } from "./variant-colors";

export const layeredThemeOverride: MantineThemeOverride = {
  fontFamily: lyFontStack,
  headings: layeredHeadings,
  variantColorResolver: layeredVariantColorResolver,
  components: layeredComponents,
};

export { withLayeredCssVariables } from "./css-variables";
export { layeredModalsProviderProps } from "./modals-provider";
export * from "./tokens";
