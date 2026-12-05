import { rem } from "@mantine/core";
import type {
  ConvertCSSVariablesInput,
  CSSVariablesResolver,
  MantineTheme,
} from "@mantine/core";
import {
  lyColors,
  lyFocus,
  lyFontFamily,
  lyFontFeatures,
  lyIcon,
  lyRadius,
  lyShadows,
  lySpacing,
  lyStatusColors,
  lyType,
} from "./tokens";

type CSSVariables = Record<`--${string}`, string>;

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function prefixed(
  prefix: string,
  values: Record<string, string | number>,
  format: (value: string | number) => string = String,
): CSSVariables {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--ly-${prefix}${kebab(key)}`, format(value)]),
  );
}

// Layered tokens as CSS variables. Colors and shadows exist in the light scheme only.
export function layeredCssVariables(theme: MantineTheme): ConvertCSSVariablesInput {
  const status: CSSVariables = {};
  for (const [color, { bg, text }] of Object.entries(lyStatusColors)) {
    status[`--ly-status-${color}-bg`] = bg;
    status[`--ly-status-${color}-text`] = text;
  }

  const type: CSSVariables = {};
  for (const [role, spec] of Object.entries(lyType)) {
    const name = `--ly-${kebab(role)}` as const;
    type[`${name}-size`] = rem(spec.size);
    type[`${name}-weight`] = String(spec.weight);
    type[`${name}-line-height`] = String(spec.lineHeight);
    if (spec.letterSpacing) type[`${name}-letter-spacing`] = spec.letterSpacing;
  }

  return {
    variables: {
      "--ly-font-family": `"${lyFontFamily}", ${theme.fontFamily}`,
      "--ly-font-features": lyFontFeatures,
      ...type,
      ...prefixed("radius-", lyRadius, rem),
      ...prefixed("space-", lySpacing, rem),
      ...prefixed("focus-", lyFocus, rem),
      "--ly-icon-stroke": String(lyIcon.stroke),
      "--ly-icon-stroke-empty": String(lyIcon.strokeEmpty),
      "--ly-icon-size": rem(lyIcon.size),
    },
    light: {
      ...prefixed("", lyColors),
      ...status,
      ...prefixed("shadow-", lyShadows),
    },
    dark: {},
  };
}

export function withLayeredCssVariables(base: CSSVariablesResolver): CSSVariablesResolver {
  return (theme) => {
    const resolved = base(theme);
    const layered = layeredCssVariables(theme);
    return {
      variables: { ...layered.variables, ...resolved.variables },
      light: { ...layered.light, ...resolved.light },
      dark: { ...layered.dark, ...resolved.dark },
    };
  };
}
