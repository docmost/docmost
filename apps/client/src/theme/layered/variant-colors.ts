import { defaultVariantColorsResolver } from "@mantine/core";
import type { VariantColorsResolver } from "@mantine/core";

// Mantine's default; Button and ActionIcon take Layered colors from button-colors.ts through their theme vars.
export const layeredVariantColorResolver: VariantColorsResolver = (input) =>
  defaultVariantColorsResolver(input);
