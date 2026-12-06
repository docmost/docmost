// Button and ActionIcon colors and sizes, applied through their theme vars.
import { rem } from "@mantine/core";
import type { ButtonProps, MantineColor, MantineTheme } from "@mantine/core";
import { lyColorVar } from "./css-variables";

export type LayeredButtonRole = "primary" | "secondary" | "ghost" | "ghostAccent" | "ghostDestructive";

export interface LayeredButtonInput {
  theme: MantineTheme;
  variant?: string;
  color?: MantineColor;
}

// Values for the component's bg, hover, color and border variables; unset keeps Mantine's.
export interface LayeredButtonColors {
  background?: string;
  hover?: string;
  color?: string;
  border?: string;
}

const NEUTRAL_COLORS: MantineColor[] = ["gray", "dark"];

// Missing variant and color default to filled and primary, as in Mantine.
// Returns null for buttons that keep Mantine's colors.
export function layeredButtonRole({ theme, variant, color }: LayeredButtonInput): LayeredButtonRole | null {
  const resolvedVariant = variant || "filled";
  const resolvedColor = color || theme.primaryColor;
  const primary = resolvedColor === theme.primaryColor;

  if (resolvedVariant === "default") return "secondary";
  if (resolvedVariant === "filled") return primary ? "primary" : null;
  if (resolvedVariant !== "subtle") return null;
  if (primary) return "ghostAccent";
  if (NEUTRAL_COLORS.includes(resolvedColor)) return "ghost";
  if (resolvedColor === "red") return "ghostDestructive";
  return null;
}

// Icon buttons use the tertiary color, accent ghosts included, and text buttons the text color.
// Fallbacks are the theme's resolved colors, used in dark.
export function layeredButtonColors(input: LayeredButtonInput, kind: "button" | "icon"): LayeredButtonColors {
  const role = layeredButtonRole(input);
  if (!role) return {};

  const { theme } = input;
  const today = theme.variantColorResolver({
    theme,
    variant: input.variant || "filled",
    color: input.color || theme.primaryColor,
  });
  const neutral = kind === "icon" ? "textTertiary" : "text";

  switch (role) {
    case "primary":
      return {
        background: lyColorVar("accent", today.background),
        hover: lyColorVar("accentHover", today.hover),
      };
    case "secondary":
      return {
        background: lyColorVar("panel", today.background),
        hover: lyColorVar("hoverSecondary", today.hover),
        color: lyColorVar(neutral, today.color),
        border: `${rem(1)} solid ${lyColorVar("buttonBorder", "var(--mantine-color-default-border)")}`,
      };
    case "ghost":
      return { hover: lyColorVar("hoverGhost", today.hover), color: lyColorVar(neutral, today.color) };
    case "ghostAccent":
      return {
        hover: lyColorVar("hoverGhost", today.hover),
        color: lyColorVar(kind === "icon" ? "textTertiary" : "accent", today.color),
      };
    case "ghostDestructive":
      return { hover: lyColorVar("destructiveHover", today.hover), color: lyColorVar("error", today.color) };
  }
}

// xs becomes the 32px / 13px toolbar size; Mantine's sm already is 36px / 14px.
export function layeredButtonSize(size: ButtonProps["size"]) {
  if (size !== "xs") return {};
  return {
    "--button-height": "var(--ly-control-height-xs)",
    "--button-fz": "var(--ly-label-size)",
  } as const;
}
