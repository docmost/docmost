// UI kit helpers: inline-overlay props, token names as CSS variables, WCAG contrast from hex values.

export const noop = () => {};

// Mantine `attributes` prop: forces focus on the field element only, not on its sections.
export const FORCE_FOCUS_INPUT = { input: { "data-ly-force": "focus" } } as const;

// Inline overlays: rendered in place, never flipped or shifted, and never hidden while scrolling.
export const INLINE_FLOATING = {
  withinPortal: false,
  middlewares: { flip: false, shift: false },
  hideDetached: false,
} as const;

// Same naming as css-variables.ts: camelCase token keys become kebab-case variable names.
export const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export const docmostVar = (name: string) => `var(--docmost-${kebab(name)})`;

export function hexToRgb(value: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((c) => c + c)
          .join("")
      : match[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

const linear = (channel: number) => {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

// WCAG 2 relative luminance.
export function luminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

// Contrast ratio between two hex colors, or null when either is not a hex color (e.g. rgba).
export function contrastRatio(foreground: string, background: string): number | null {
  const fg = hexToRgb(foreground);
  const bg = hexToRgb(background);
  if (!fg || !bg) return null;
  const [light, dark] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

// Ratio and the levels it passes, written out so it doesn't rely on color.
export function describeContrast(ratio: number): string {
  const verdict = ratio >= 4.5 ? "AA text" : ratio >= 3 ? "large text and UI only" : "below 3:1";
  return `${ratio.toFixed(2)}:1, ${verdict}`;
}
