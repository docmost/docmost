import { CSSProperties } from "react";
import "./choice-color.css";

const CHOICE_COLORS = new Set([
  "gray", "red", "pink", "grape", "violet", "indigo", "blue",
  "cyan", "teal", "green", "lime", "yellow", "orange",
]);

export const NO_COLOR_DOT = "var(--choice-no-color-dot)";

export function choiceColor(color: string): CSSProperties {
  const name = CHOICE_COLORS.has(color) ? color : "gray";
  return {
    backgroundColor: `var(--choice-${name}-bg)`,
    color: `var(--choice-${name}-text)`,
  };
}
