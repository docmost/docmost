import { defaultVariantColorsResolver } from "@mantine/core";
import type { VariantColorsResolver } from "@mantine/core";

// Mantine's default; Button and ActionIcon take Docmost colors from button-colors.ts through their theme vars.
export const docmostVariantColorResolver: VariantColorsResolver = (input) =>
  defaultVariantColorsResolver(input);
