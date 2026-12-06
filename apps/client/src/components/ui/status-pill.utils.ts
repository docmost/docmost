import type { LyStatusColor } from "@/theme/layered/tokens";

// The Mantine color of the light Badge each status color replaces; dark mode keeps that Badge's colors.
const MANTINE_COLOR_BY_STATUS_COLOR: Record<LyStatusColor, string> = {
  neutral: "gray",
  blue: "blue",
  violet: "violet",
  orange: "orange",
  green: "green",
  yellow: "yellow",
  red: "red",
};

// Mantine colors a status Badge may use, by the status color that replaces them.
const STATUS_COLOR_BY_MANTINE_COLOR: Record<string, LyStatusColor> = {
  gray: "neutral",
  blue: "blue",
  violet: "violet",
  grape: "violet",
  indigo: "violet",
  orange: "orange",
  green: "green",
  teal: "green",
  yellow: "yellow",
  red: "red",
};

// The status color for a status Badge's Mantine color, or null when it keeps its Badge.
export function toStatusPillColor(mantineColor: string): LyStatusColor | null {
  return STATUS_COLOR_BY_MANTINE_COLOR[mantineColor] ?? null;
}

// The Layered status color in light, the replaced Badge's light variant colors in dark.
export function statusPillColors(color: LyStatusColor) {
  const mantine = MANTINE_COLOR_BY_STATUS_COLOR[color];
  return {
    background: `var(--ly-status-${color}-bg, var(--mantine-color-${mantine}-light))`,
    color: `var(--ly-status-${color}-text, var(--mantine-color-${mantine}-light-color))`,
  };
}
