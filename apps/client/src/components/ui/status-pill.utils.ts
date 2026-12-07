import type { DocmostStatusColor } from "@/theme/tokens";

// The Mantine color of the light Badge each status color replaces; dark mode keeps that Badge's colors.
const MANTINE_COLOR_BY_STATUS_COLOR: Record<DocmostStatusColor, string> = {
  neutral: "gray",
  blue: "blue",
  violet: "violet",
  orange: "orange",
  green: "green",
  yellow: "yellow",
  red: "red",
};

// Mantine colors a status Badge may use, by the status color that replaces them.
const STATUS_COLOR_BY_MANTINE_COLOR: Record<string, DocmostStatusColor> = {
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
export function toStatusPillColor(mantineColor: string): DocmostStatusColor | null {
  return STATUS_COLOR_BY_MANTINE_COLOR[mantineColor] ?? null;
}

// The Docmost status color in light, the replaced Badge's light variant colors in dark.
export function statusPillColors(color: DocmostStatusColor) {
  const mantine = MANTINE_COLOR_BY_STATUS_COLOR[color];
  return {
    background: `var(--docmost-status-${color}-bg, var(--mantine-color-${mantine}-light))`,
    color: `var(--docmost-status-${color}-text, var(--mantine-color-${mantine}-light-color))`,
  };
}
