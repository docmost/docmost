import { rem } from "@mantine/core";
import type {
  ConvertCSSVariablesInput,
  CSSVariablesResolver,
  MantineTheme,
} from "@mantine/core";
import {
  docmostCheckbox,
  docmostColors,
  docmostDarkColors,
  docmostDarkScale,
  docmostDarkShadows,
  docmostDarkStatusColors,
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

// A Docmost color variable, with a fallback for when it's undefined.
export const docmostColorVar = (token: keyof typeof docmostColors, fallback: string) =>
  `var(--dds-${kebab(token)}, ${fallback})`;

function prefixed(
  prefix: string,
  values: Record<string, string | number>,
  format: (value: string | number) => string = String,
): CSSVariables {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--dds-${prefix}${kebab(key)}`, format(value)]),
  );
}

// Docmost tokens as CSS variables; colors and shadows have a value per scheme.
export function docmostCssVariables(theme: MantineTheme): ConvertCSSVariablesInput {
  const schemeVariables = (
    colors: Record<keyof typeof docmostColors, string>,
    statusColors: typeof docmostStatusColors,
    shadows: Record<keyof typeof docmostShadows, string>,
  ): CSSVariables => {
    const status: CSSVariables = {};
    for (const [color, { bg, text }] of Object.entries(statusColors)) {
      status[`--dds-status-${color}-bg`] = bg;
      status[`--dds-status-${color}-text`] = text;
    }
    return { ...prefixed("", colors), ...status, ...prefixed("shadow-", shadows) };
  };

  const type: CSSVariables = {};
  for (const [role, spec] of Object.entries(docmostType)) {
    const name = `--dds-${kebab(role)}` as const;
    type[`${name}-size`] = rem(spec.size);
    type[`${name}-weight`] = String(spec.weight);
    type[`${name}-line-height`] = String(spec.lineHeight);
    if (spec.letterSpacing) type[`${name}-letter-spacing`] = spec.letterSpacing;
  }

  return {
    variables: {
      "--dds-font-family": docmostFontStack,
      "--dds-font-features": docmostFontFeatures,
      // Body letter-spacing at the 14px body size, as a length so descendants inherit it unscaled.
      "--dds-body-tracking": rem(docmostType.body.size * parseFloat(docmostType.body.letterSpacing ?? "0")),
      ...type,
      ...prefixed("radius-", docmostRadius, rem),
      ...prefixed("space-", docmostSpacing, rem),
      ...prefixed("focus-", docmostFocus, rem),
      ...prefixed("control-height-", docmostControlHeight, rem),
      "--dds-icon-stroke": String(docmostIcon.stroke),
      "--dds-icon-stroke-empty": String(docmostIcon.strokeEmpty),
      "--dds-icon-size": rem(docmostIcon.size),
      "--dds-icon-button-size": rem(docmostIcon.buttonSize),
      "--dds-field-padding-x": rem(docmostField.paddingX),
      "--dds-field-font-size-xs": rem(docmostField.fontSizeXs),
      "--dds-field-textarea-padding-y": rem(docmostField.textareaPaddingY),
      "--dds-field-textarea-line-height": String(docmostField.textareaLineHeight),
      "--dds-field-number-controls-width": rem(docmostField.numberControlsWidth),
      "--dds-field-number-chevron-size": rem(docmostField.numberChevronSize),
      ...prefixed("select-", docmostSelect, rem),
      ...prefixed("search-", docmostSearch, rem),
      ...prefixed("checkbox-", docmostCheckbox, rem),
      ...prefixed("switch-", docmostSwitch, rem),
      "--dds-switch-thumb-inset": rem((docmostSwitch.height - docmostSwitch.thumbSize) / 2),
      ...prefixed("settings-row-", docmostSettingsRow, rem),
      ...prefixed("modal-", docmostModal, rem),
      // A header with a one-line title: its padding, the 32px close button and the 1px border.
      "--dds-modal-header-height": rem(docmostModal.headerPadding * 2 + docmostIcon.buttonSize + 1),
      ...prefixed("table-", docmostTable, rem),
      ...prefixed("menu-", docmostMenu, rem),
      ...prefixed("status-pill-", docmostStatusPill, rem),
      ...prefixed("tag-", docmostTag, rem),
      ...prefixed("segmented-", docmostSegmented, rem),
    },
    light: schemeVariables(docmostColors, docmostStatusColors, docmostShadows),
    dark: schemeVariables(docmostDarkColors, docmostDarkStatusColors, docmostDarkShadows),
  };
}

// Values for the Mantine semantic variables Docmost remaps.
export function mantineRemapVariables(colors: Record<keyof typeof docmostColors, string>): CSSVariables {
  return Object.fromEntries(Object.entries(docmostMantineRemaps).map(([name, token]) => [name, colors[token]]));
}

// Values for Mantine's xs to lg shadows. theme.shadows stays Mantine's.
export function mantineShadowVariables(shadows: Record<keyof typeof docmostShadows, string>): CSSVariables {
  return Object.fromEntries(
    Object.entries(docmostMantineShadows).map(([size, token]) => [`--mantine-shadow-${size}`, shadows[token]]),
  );
}

// Graphite values for Mantine's dark shades, in the dark scheme only: light reads of them keep Mantine's.
export function mantineDarkScaleVariables(): CSSVariables {
  return Object.fromEntries(docmostDarkScale.map((value, shade) => [`--mantine-color-dark-${shade}`, value]));
}

export function withDocmostCssVariables(base: CSSVariablesResolver): CSSVariablesResolver {
  return (theme) => {
    const resolved = base(theme);
    const docmost = docmostCssVariables(theme);
    return {
      variables: { ...docmost.variables, ...resolved.variables },
      light: {
        ...docmost.light,
        ...resolved.light,
        ...mantineRemapVariables(docmostColors),
        ...mantineShadowVariables(docmostShadows),
      },
      dark: {
        ...docmost.dark,
        ...resolved.dark,
        ...mantineRemapVariables(docmostDarkColors),
        ...mantineShadowVariables(docmostDarkShadows),
        ...mantineDarkScaleVariables(),
      },
    };
  };
}
