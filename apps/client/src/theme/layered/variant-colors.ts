import { defaultVariantColorsResolver } from "@mantine/core";
import type { VariantColorsResolver } from "@mantine/core";

// Layered variant + color combinations land here (Buttons step); until then Mantine's default.
export const layeredVariantColorResolver: VariantColorsResolver = (input) =>
  defaultVariantColorsResolver(input);
