import "@fontsource-variable/inter";
import "./global.css";
import { rem } from "@mantine/core";
import type { MantineThemeOverride } from "@mantine/core";
import { docmostComponents } from "./components";
import { docmostHeadings } from "./components/Title";
import { docmostFontStack, docmostRadiusScale } from "./tokens";
import { docmostVariantColorResolver } from "./variant-colors";

// Shadows stay Mantine's here: the light scheme takes the Docmost ones from the CSS variables resolver.
export const docmostThemeOverride: MantineThemeOverride = {
  fontFamily: docmostFontStack,
  headings: docmostHeadings,
  defaultRadius: "sm",
  radius: {
    xs: rem(docmostRadiusScale.xs),
    sm: rem(docmostRadiusScale.sm),
    md: rem(docmostRadiusScale.md),
    lg: rem(docmostRadiusScale.lg),
    xl: rem(docmostRadiusScale.xl),
  },
  variantColorResolver: docmostVariantColorResolver,
  components: docmostComponents,
};
