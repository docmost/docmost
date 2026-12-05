import { rem } from "@mantine/core";
import type {
  ConvertCSSVariablesInput,
  CSSVariablesResolver,
  MantineTheme,
} from "@mantine/core";
import {
  lyCheckbox,
  lyColors,
  lyControlHeight,
  lyEditorFontFamily,
  lyField,
  lyFocus,
  lyFontFeatures,
  lyFontStack,
  lyIcon,
  lyMantineRemaps,
  lyMantineShadows,
  lyMenu,
  lyModal,
  lyRadius,
  lySearch,
  lySegmented,
  lySelect,
  lySettingsRow,
  lyShadows,
  lySpacing,
  lyStatusColors,
  lyStatusPill,
  lySwitch,
  lyTable,
  lyTag,
  lyType,
} from "./tokens";

type CSSVariables = Record<`--${string}`, string>;

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// A Layered color with the value used where it is undefined: the dark scheme keeps today's.
export const lyColorVar = (token: keyof typeof lyColors, fallback: string) =>
  `var(--ly-${kebab(token)}, ${fallback})`;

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
      "--ly-font-family": lyFontStack,
      "--ly-editor-font-family": lyEditorFontFamily,
      "--ly-font-features": lyFontFeatures,
      // Body letter-spacing at the 14px body size, as a length so descendants inherit it unscaled.
      "--ly-body-tracking": rem(lyType.body.size * parseFloat(lyType.body.letterSpacing ?? "0")),
      ...type,
      ...prefixed("radius-", lyRadius, rem),
      ...prefixed("space-", lySpacing, rem),
      ...prefixed("focus-", lyFocus, rem),
      ...prefixed("control-height-", lyControlHeight, rem),
      "--ly-icon-stroke": String(lyIcon.stroke),
      "--ly-icon-stroke-empty": String(lyIcon.strokeEmpty),
      "--ly-icon-size": rem(lyIcon.size),
      "--ly-icon-button-size": rem(lyIcon.buttonSize),
      "--ly-field-padding-x": rem(lyField.paddingX),
      "--ly-field-font-size-xs": rem(lyField.fontSizeXs),
      "--ly-field-textarea-padding-y": rem(lyField.textareaPaddingY),
      "--ly-field-textarea-line-height": String(lyField.textareaLineHeight),
      "--ly-field-number-controls-width": rem(lyField.numberControlsWidth),
      "--ly-field-number-chevron-size": rem(lyField.numberChevronSize),
      ...prefixed("select-", lySelect, rem),
      ...prefixed("search-", lySearch, rem),
      ...prefixed("checkbox-", lyCheckbox, rem),
      ...prefixed("switch-", lySwitch, rem),
      "--ly-switch-thumb-inset": rem((lySwitch.height - lySwitch.thumbSize) / 2),
      ...prefixed("settings-row-", lySettingsRow, rem),
      ...prefixed("modal-", lyModal, rem),
      // A header with a one-line title: its padding, the 32px close button and the 1px border.
      "--ly-modal-header-height": rem(lyModal.headerPadding * 2 + lyIcon.buttonSize + 1),
      ...prefixed("table-", lyTable, rem),
      ...prefixed("menu-", lyMenu, rem),
      ...prefixed("status-pill-", lyStatusPill, rem),
      ...prefixed("tag-", lyTag, rem),
      ...prefixed("segmented-", lySegmented, rem),
    },
    light: {
      ...prefixed("", lyColors),
      ...status,
      ...prefixed("shadow-", lyShadows),
    },
    dark: {},
  };
}

// Light-scheme values for the Mantine semantic variables Layered remaps; dark keeps today's.
export function layeredMantineRemaps(): CSSVariables {
  return Object.fromEntries(
    Object.entries(lyMantineRemaps).map(([name, token]) => [name, lyColors[token]]),
  );
}

// Light-scheme values for Mantine's xs to lg shadows; theme.shadows stays Mantine's, so the shared and dark values do.
export function layeredMantineShadows(): CSSVariables {
  return Object.fromEntries(
    Object.entries(lyMantineShadows).map(([size, token]) => [`--mantine-shadow-${size}`, lyShadows[token]]),
  );
}

export function withLayeredCssVariables(base: CSSVariablesResolver): CSSVariablesResolver {
  return (theme) => {
    const resolved = base(theme);
    const layered = layeredCssVariables(theme);
    return {
      variables: { ...layered.variables, ...resolved.variables },
      light: { ...layered.light, ...resolved.light, ...layeredMantineRemaps(), ...layeredMantineShadows() },
      dark: { ...layered.dark, ...resolved.dark },
    };
  };
}
