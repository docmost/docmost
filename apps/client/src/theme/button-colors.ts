// Button and ActionIcon colors and sizes, applied through their theme vars.
import { rem } from "@mantine/core";
import type { ButtonProps, MantineColor, MantineTheme } from "@mantine/core";
import { docmostColorVar } from "./css-variables";

export type DocmostButtonRole = "primary" | "secondary" | "ghost" | "ghostAccent" | "ghostDestructive";

export interface DocmostButtonInput {
  theme: MantineTheme;
  variant?: string;
  color?: MantineColor;
}

// Values for the component's bg, hover, color and border variables; unset keeps Mantine's.
export interface DocmostButtonColors {
  background?: string;
  hover?: string;
  color?: string;
  border?: string;
}

const NEUTRAL_COLORS: MantineColor[] = ["gray", "dark"];

// Missing variant and color default to filled and primary, as in Mantine.
// Returns null for buttons that keep Mantine's colors.
export function docmostButtonRole({ theme, variant, color }: DocmostButtonInput): DocmostButtonRole | null {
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
// Fallbacks are the theme's resolved colors, for an undefined variable.
export function docmostButtonColors(input: DocmostButtonInput, kind: "button" | "icon"): DocmostButtonColors {
  const role = docmostButtonRole(input);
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
        background: docmostColorVar("accent", today.background),
        hover: docmostColorVar("accentHover", today.hover),
      };
    case "secondary":
      return {
        background: docmostColorVar("panel", today.background),
        hover: docmostColorVar("hoverSecondary", today.hover),
        color: docmostColorVar(neutral, today.color),
        border: `${rem(1)} solid ${docmostColorVar("buttonBorder", "var(--mantine-color-default-border)")}`,
      };
    case "ghost":
      return { hover: docmostColorVar("hoverGhost", today.hover), color: docmostColorVar(neutral, today.color) };
    case "ghostAccent":
      return {
        hover: docmostColorVar("hoverGhost", today.hover),
        color: docmostColorVar(kind === "icon" ? "textTertiary" : "accentText", today.color),
      };
    case "ghostDestructive":
      return { hover: docmostColorVar("destructiveHover", today.hover), color: docmostColorVar("error", today.color) };
  }
}

// xs becomes the 32px / 13px toolbar size; Mantine's sm already is 36px / 14px.
export function docmostButtonSize(size: ButtonProps["size"]) {
  if (size !== "xs") return {};
  return {
    "--button-height": "var(--dds-control-height-xs)",
    "--button-fz": "var(--dds-label-size)",
  } as const;
}
