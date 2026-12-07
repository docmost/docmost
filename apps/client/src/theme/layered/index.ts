import "@fontsource-variable/inter";
import "./global.css";
import { rem } from "@mantine/core";
import type { MantineThemeOverride } from "@mantine/core";
import { layeredComponents } from "./components";
import { layeredHeadings } from "./components/Title";
import { lyFontStack, lyRadiusScale } from "./tokens";
import { layeredVariantColorResolver } from "./variant-colors";

// Shadows stay Mantine's here: the light scheme takes the Layered ones from the CSS variables resolver.
export const layeredThemeOverride: MantineThemeOverride = {
  fontFamily: lyFontStack,
  headings: layeredHeadings,
  defaultRadius: "sm",
  radius: {
    xs: rem(lyRadiusScale.xs),
    sm: rem(lyRadiusScale.sm),
    md: rem(lyRadiusScale.md),
    lg: rem(lyRadiusScale.lg),
    xl: rem(lyRadiusScale.xl),
  },
  variantColorResolver: layeredVariantColorResolver,
  components: layeredComponents,
};

export { withLayeredCssVariables } from "./css-variables";
export { layeredModalsProviderProps } from "./modals-provider";
export { LayeredNotification } from "./layered-notification";
export { layeredNotificationsProps } from "./notifications";
export * from "./tokens";
