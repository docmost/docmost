// Layered button colors, radius and size, set through each component's theme vars.
import { rem } from "@mantine/core";
import type { ButtonProps, MantineColor, MantineRadius, MantineTheme } from "@mantine/core";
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

// Same defaults as Mantine: no variant is filled, no color is the primary color. null keeps Mantine's colors.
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

// Icon buttons take the tertiary icon, accent ghosts included; labels the text color. Fallbacks are what the theme resolves today.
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

// Layered control radius unless a radius prop is set.
export const layeredControlRadius = (radius: MantineRadius | number | undefined) =>
  radius === undefined ? "var(--ly-radius-control)" : undefined;

// xs becomes the 32px / 13px toolbar size; Mantine's sm already is 36px / 14px.
export function layeredButtonSize(size: ButtonProps["size"]) {
  if (size !== "xs") return {};
  return {
    "--button-height": "var(--ly-control-height-xs)",
    "--button-fz": "var(--ly-label-size)",
  } as const;
}
