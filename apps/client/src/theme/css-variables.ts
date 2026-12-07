import { rem } from "@mantine/core";
import type {
  ConvertCSSVariablesInput,
  CSSVariablesResolver,
  MantineTheme,
} from "@mantine/core";
import {
  docmostCheckbox,
  docmostColors,
  docmostControlHeight,
  docmostField,
  docmostFocus,
  docmostFontFeatures,
  docmostFontStack,
  docmostIcon,
  docmostMantineRemaps,
  docmostMantineShadows,
  docmostMenu,
  docmostModal,
  docmostRadius,
  docmostSearch,
  docmostSegmented,
  docmostSelect,
  docmostSettingsRow,
  docmostShadows,
  docmostSpacing,
  docmostStatusColors,
  docmostStatusPill,
  docmostSwitch,
  docmostTable,
  docmostTag,
  docmostType,
} from "./tokens";

type CSSVariables = Record<`--${string}`, string>;

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// A Docmost color variable, with a fallback for the dark scheme where it's undefined.
export const docmostColorVar = (token: keyof typeof docmostColors, fallback: string) =>
  `var(--docmost-${kebab(token)}, ${fallback})`;

function prefixed(
  prefix: string,
  values: Record<string, string | number>,
  format: (value: string | number) => string = String,
): CSSVariables {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--docmost-${prefix}${kebab(key)}`, format(value)]),
  );
}

// Docmost tokens as CSS variables. Colors and shadows exist in the light scheme only.
export function docmostCssVariables(theme: MantineTheme): ConvertCSSVariablesInput {
  const status: CSSVariables = {};
  for (const [color, { bg, text }] of Object.entries(docmostStatusColors)) {
    status[`--docmost-status-${color}-bg`] = bg;
    status[`--docmost-status-${color}-text`] = text;
  }

  const type: CSSVariables = {};
  for (const [role, spec] of Object.entries(docmostType)) {
    const name = `--docmost-${kebab(role)}` as const;
    type[`${name}-size`] = rem(spec.size);
    type[`${name}-weight`] = String(spec.weight);
    type[`${name}-line-height`] = String(spec.lineHeight);
    if (spec.letterSpacing) type[`${name}-letter-spacing`] = spec.letterSpacing;
  }

  return {
    variables: {
      "--docmost-font-family": docmostFontStack,
      "--docmost-font-features": docmostFontFeatures,
      // Body letter-spacing at the 14px body size, as a length so descendants inherit it unscaled.
      "--docmost-body-tracking": rem(docmostType.body.size * parseFloat(docmostType.body.letterSpacing ?? "0")),
      ...type,
      ...prefixed("radius-", docmostRadius, rem),
      ...prefixed("space-", docmostSpacing, rem),
      ...prefixed("focus-", docmostFocus, rem),
      ...prefixed("control-height-", docmostControlHeight, rem),
      "--docmost-icon-stroke": String(docmostIcon.stroke),
      "--docmost-icon-stroke-empty": String(docmostIcon.strokeEmpty),
      "--docmost-icon-size": rem(docmostIcon.size),
      "--docmost-icon-button-size": rem(docmostIcon.buttonSize),
      "--docmost-field-padding-x": rem(docmostField.paddingX),
      "--docmost-field-font-size-xs": rem(docmostField.fontSizeXs),
      "--docmost-field-textarea-padding-y": rem(docmostField.textareaPaddingY),
      "--docmost-field-textarea-line-height": String(docmostField.textareaLineHeight),
      "--docmost-field-number-controls-width": rem(docmostField.numberControlsWidth),
      "--docmost-field-number-chevron-size": rem(docmostField.numberChevronSize),
      ...prefixed("select-", docmostSelect, rem),
      ...prefixed("search-", docmostSearch, rem),
      ...prefixed("checkbox-", docmostCheckbox, rem),
      ...prefixed("switch-", docmostSwitch, rem),
      "--docmost-switch-thumb-inset": rem((docmostSwitch.height - docmostSwitch.thumbSize) / 2),
      ...prefixed("settings-row-", docmostSettingsRow, rem),
      ...prefixed("modal-", docmostModal, rem),
      // A header with a one-line title: its padding, the 32px close button and the 1px border.
      "--docmost-modal-header-height": rem(docmostModal.headerPadding * 2 + docmostIcon.buttonSize + 1),
      ...prefixed("table-", docmostTable, rem),
      ...prefixed("menu-", docmostMenu, rem),
      ...prefixed("status-pill-", docmostStatusPill, rem),
      ...prefixed("tag-", docmostTag, rem),
      ...prefixed("segmented-", docmostSegmented, rem),
    },
    light: {
      ...prefixed("", docmostColors),
      ...status,
      ...prefixed("shadow-", docmostShadows),
    },
    dark: {},
  };
}

// Light-scheme values for the Mantine semantic variables Docmost remaps.
export function mantineRemapVariables(): CSSVariables {
  return Object.fromEntries(
    Object.entries(docmostMantineRemaps).map(([name, token]) => [name, docmostColors[token]]),
  );
}

// Light-scheme values for Mantine's xs to lg shadows. theme.shadows stays Mantine's, so dark is unchanged.
export function mantineShadowVariables(): CSSVariables {
  return Object.fromEntries(
    Object.entries(docmostMantineShadows).map(([size, token]) => [`--mantine-shadow-${size}`, docmostShadows[token]]),
  );
}

export function withDocmostCssVariables(base: CSSVariablesResolver): CSSVariablesResolver {
  return (theme) => {
    const resolved = base(theme);
    const docmost = docmostCssVariables(theme);
    return {
      variables: { ...docmost.variables, ...resolved.variables },
      light: { ...docmost.light, ...resolved.light, ...mantineRemapVariables(), ...mantineShadowVariables() },
      dark: { ...docmost.dark, ...resolved.dark },
    };
  };
}
