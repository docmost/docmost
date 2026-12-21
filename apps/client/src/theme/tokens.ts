import { DEFAULT_THEME } from "@mantine/core";
import type { MantineColorsTuple } from "@mantine/core";

export const docmostColors = {
  canvas: "#f3f4f6",
  panel: "#ffffff",
  text: "#111318",
  textSecondary: "#5b616e",
  textTertiary: "#6b7280",
  accent: "#0b60d8",
  accentHover: "#0a55c0",
  accentRing: "rgba(11, 96, 216, 0.15)",
  accentText: "#0b60d8",
  lineSection: "#eaecf0",
  lineRow: "#f0f1f4",
  lineHeader: "#eef0f3",
  surfaceSubtle: "#fafbfc",
  // Below WCAG's 3:1 non-text contrast for input borders.
  fieldBorder: "#d4d7dd",
  buttonBorder: "#e3e5e9",
  hoverGhost: "#f3f4f6",
  hoverSecondary: "#f8f9fb",
  disabledBg: "#eceef1",
  disabledText: "#9aa0aa",
  readonlyBg: "#f6f7f9",
  readonlyBorder: "#eaecf0",
  readonlyText: "#5b616e",
  error: "#bc2727",
  // Destructive ghost button hover: error at 6%.
  destructiveHover: "rgba(188, 39, 39, 0.06)",
  switchOff: "#c4c8cf",
  // Drag handles and separators only, never text.
  decorative: "#9aa0aa",
  // 1px ring around the search field's key hint.
  keyHintRing: "rgba(17, 19, 24, 0.08)",
  // 1px ring around a search field at rest. Dark only: there the canvas fill alone is 1.05:1 on the page.
  searchRing: "transparent",
  // Modal overlay: #111318 at 36%.
  overlay: "rgba(17, 19, 24, 0.36)",
} as const;

// Mantine semantic variables both schemes take from Docmost colors.
// The placeholder is 4.83:1 on the white fields of both variants in light.
export const docmostMantineRemaps = {
  "--mantine-color-text": "text",
  "--mantine-color-dimmed": "textSecondary",
  "--mantine-color-placeholder": "textTertiary",
  "--mantine-color-default-border": "buttonBorder",
  "--mantine-color-default-hover": "hoverSecondary",
  "--mantine-color-error": "error",
  "--mantine-primary-color-filled": "accent",
  "--mantine-primary-color-filled-hover": "accentHover",
  "--mantine-color-anchor": "accentText",
} as const satisfies Record<`--mantine-${string}`, keyof typeof docmostColors>;

// Mantine semantic variables only dark takes from Docmost colors: its dark shades drift from the dark accent and error.
export const docmostMantineDarkRemaps = {
  "--mantine-color-blue-filled": "accent",
  "--mantine-color-blue-filled-hover": "accentHover",
  "--mantine-color-red-text": "error",
} as const satisfies Record<`--mantine-${string}`, keyof typeof docmostColors>;

export type DocmostStatusColor = "neutral" | "blue" | "violet" | "orange" | "green" | "yellow" | "red";

export const docmostStatusColors: Record<DocmostStatusColor, { bg: string; text: string }> = {
  neutral: { bg: "#eef0f3", text: "#5b616e" },
  blue: { bg: "#edf3fd", text: "#0a55c0" },
  violet: { bg: "#f3f0fe", text: "#5b3cc4" },
  orange: { bg: "#fdf1e7", text: "#a63508" },
  green: { bg: "#ebf7ee", text: "#1b5e20" },
  yellow: { bg: "#fdf3cf", text: "#6b5300" },
  // The error text on the destructive ghost hover tint.
  red: { bg: docmostColors.destructiveHover, text: docmostColors.error },
};

export const docmostShadows = {
  card: "0 0 0 1px rgba(17, 19, 24, 0.08), 0 1px 2px rgba(17, 19, 24, 0.04)",
  panel:
    "0 0 0 1px rgba(17, 19, 24, 0.06), 0 1px 2px rgba(17, 19, 24, 0.04), 0 12px 32px -16px rgba(17, 19, 24, 0.12)",
  popover: "0 0 0 1px rgba(17, 19, 24, 0.06), 0 16px 40px -12px rgba(17, 19, 24, 0.28)",
  modal: "0 0 0 1px rgba(17, 19, 24, 0.06), 0 24px 48px -12px rgba(17, 19, 24, 0.28)",
  selected: "0 0 0 1px rgba(17, 19, 24, 0.06), 0 1px 2px rgba(17, 19, 24, 0.06)",
  buttonPrimary: "0 1px 2px rgba(11, 96, 216, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
  buttonSecondary: "0 1px 1px rgba(17, 19, 24, 0.04)",
  input: "0 1px 2px rgba(17, 19, 24, 0.04)",
  switchThumb: "0 1px 2px rgba(17, 19, 24, 0.2)",
} as const;

export const docmostDarkColors: Record<keyof typeof docmostColors, string> = {
  canvas: "#131416",
  panel: "#1f2125",
  text: "#e4e6ea",
  textSecondary: "#9ba0a9",
  textTertiary: "#8a8f98",
  accent: "#1a6ae6",
  accentHover: "#1863d6",
  accentRing: "rgba(91, 155, 248, 0.3)",
  accentText: "#5b9bf8",
  lineSection: "rgba(255, 255, 255, 0.08)",
  lineRow: "rgba(255, 255, 255, 0.06)",
  lineHeader: "rgba(255, 255, 255, 0.07)",
  surfaceSubtle: "#1c1d21",
  fieldBorder: "rgba(255, 255, 255, 0.14)",
  buttonBorder: "rgba(255, 255, 255, 0.1)",
  hoverGhost: "rgba(255, 255, 255, 0.06)",
  hoverSecondary: "#25272b",
  disabledBg: "#1d1f22",
  disabledText: "#6b7079",
  readonlyBg: "#1b1c1f",
  readonlyBorder: "rgba(255, 255, 255, 0.08)",
  readonlyText: "#9ba0a9",
  error: "#e3807f",
  destructiveHover: "rgba(227, 128, 127, 0.12)",
  switchOff: "#3a3d44",
  decorative: "#5d626b",
  keyHintRing: "rgba(255, 255, 255, 0.12)",
  searchRing: "rgba(255, 255, 255, 0.08)",
  overlay: "rgba(0, 0, 0, 0.6)",
};

export const docmostDarkStatusColors: Record<DocmostStatusColor, { bg: string; text: string }> = {
  neutral: { bg: "rgba(255, 255, 255, 0.08)", text: "#a3a8b0" },
  blue: { bg: "rgba(56, 132, 245, 0.18)", text: "#8ab8fb" },
  violet: { bg: "rgba(151, 117, 250, 0.18)", text: "#bba6fb" },
  orange: { bg: "rgba(250, 140, 50, 0.16)", text: "#f3a868" },
  green: { bg: "rgba(64, 192, 87, 0.16)", text: "#7dd38f" },
  yellow: { bg: "rgba(250, 190, 40, 0.16)", text: "#ecc75a" },
  red: { bg: docmostDarkColors.destructiveHover, text: docmostDarkColors.error },
};

export const docmostDarkShadows: Record<keyof typeof docmostShadows, string> = {
  card: "0 0 0 1px rgba(255, 255, 255, 0.06), 0 1px 2px rgba(0, 0, 0, 0.3)",
  panel:
    "0 0 0 1px rgba(255, 255, 255, 0.06), 0 1px 2px rgba(0, 0, 0, 0.3), 0 12px 32px -16px rgba(0, 0, 0, 0.5)",
  popover: "0 0 0 1px rgba(255, 255, 255, 0.08), 0 16px 40px -12px rgba(0, 0, 0, 0.6)",
  modal: "0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 48px -12px rgba(0, 0, 0, 0.65)",
  selected: "0 0 0 1px rgba(255, 255, 255, 0.08), 0 1px 2px rgba(0, 0, 0, 0.3)",
  buttonPrimary: "0 1px 2px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
  buttonSecondary: "0 1px 1px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.04)",
  input: "0 1px 2px rgba(0, 0, 0, 0.3)",
  switchThumb: "0 1px 2px rgba(0, 0, 0, 0.5)",
};

export const docmostDarkScale: MantineColorsTuple = [
  "#e4e6ea",
  "#bfc3ca",
  "#9ba0a9",
  "#8a8f98",
  "#2c2e33",
  "#26282d",
  "#1f2125",
  "#18191c",
  "#131416",
  "#0e0f11",
];

// Mantine shadows both schemes take from Docmost shadows; xl keeps Mantine's.
export const docmostMantineShadows = {
  xs: "card",
  sm: "panel",
  md: "popover",
  lg: "modal",
} as const satisfies Record<"xs" | "sm" | "md" | "lg", keyof typeof docmostShadows>;

// Pixels. Avatars stay fully round (Mantine's default).
export const docmostRadius = {
  keyHint: 4,
  checkbox: 4,
  pill: 6,
  control: 8,
  track: 9,
  card: 10,
  panel: 12,
} as const;

// Pixels: Mantine's radius scale, with sm as the default radius; xl keeps Mantine's 32.
export const docmostRadiusScale = {
  xs: docmostRadius.pill,
  sm: docmostRadius.control,
  md: docmostRadius.card,
  lg: docmostRadius.panel,
  xl: 32,
} as const;

export type DocmostTypeRole = "pageTitle" | "sectionTitle" | "dialogTitle" | "body" | "label" | "description" | "caption";

export const docmostType: Record<
  DocmostTypeRole,
  { size: number; weight: number; lineHeight: number; letterSpacing?: string }
> = {
  pageTitle: { size: 20, weight: 600, lineHeight: 1.3, letterSpacing: "-0.015em" },
  sectionTitle: { size: 15, weight: 600, lineHeight: 1.35, letterSpacing: "-0.01em" },
  dialogTitle: { size: 16, weight: 600, lineHeight: 1.35, letterSpacing: "-0.01em" },
  body: { size: 14, weight: 400, lineHeight: 1.45, letterSpacing: "-0.006em" },
  label: { size: 13, weight: 500, lineHeight: 1.45 },
  // Secondary text under a label: settings rows, field descriptions and errors, dialog captions.
  description: { size: 13, weight: 400, lineHeight: 1.45 },
  caption: { size: 12, weight: 400, lineHeight: 1.4 },
};

export const docmostFontFamily = "Inter Variable";
export const docmostFontFeatures = "'cv11'";
// Inter for the app UI and editor content, with the system stack as fallback.
export const docmostFontStack = `"${docmostFontFamily}", ${DEFAULT_THEME.fontFamily}`;

// Pixels, by Mantine size: xs for toolbars, sm (the default) for forms.
export const docmostControlHeight = {
  xs: 32,
  sm: 36,
} as const;

// Pixels, except the unitless line height: form field parts the shared tokens do not cover.
export const docmostField = {
  paddingX: 12,
  fontSizeXs: 13,
  textareaPaddingY: 8,
  textareaLineHeight: 1.55,
  numberControlsWidth: 28,
  numberChevronSize: 12,
} as const;

// Pixels: select-like dropdowns, their options and value pills, and the inline table select.
export const docmostSelect = {
  dropdownPadding: 6,
  optionHeight: 32,
  optionPaddingX: 8,
  optionGap: 10,
  groupLabelPaddingTop: 10,
  groupLabelPaddingBottom: 4,
  emptyFontSize: 13,
  emptyPadding: 8,
  pillHeight: 20,
  pillRemoveIconSize: 12,
  inlineHeight: 30,
} as const;

// Pixels between a select-like trigger and its dropdown.
export const docmostSelectDropdownOffset = 6;

// Pixels: search fields (SearchInput, Combobox.Search) beyond the 32px height and 13px text of an xs field.
export const docmostSearch = {
  paddingStart: 32,
  iconSize: 15,
  keyHintSize: 18,
  keyHintFontSize: 11,
} as const;

// Pixels: the checkbox box and its gap to the label at xs, sm and unsized.
export const docmostCheckbox = {
  size: 16,
  labelGap: 10,
} as const;

// Pixels: the switch track and thumb at xs, sm and unsized; the thumb is inset evenly on the track.
export const docmostSwitch = {
  width: 34,
  height: 20,
  thumbSize: 16,
} as const;

// Pixels: the shared settings rows.
export const docmostSettingsRow = {
  gap: 16,
  textGap: 2,
  cardPaddingY: 12,
  cardPaddingX: 14,
  dependentIndent: 24,
} as const;

// Pixels: dialog header and footer padding. The header's start and the footer's sides use the modal spacing.
export const docmostModal = {
  headerPadding: 16,
  footerPaddingY: 12,
  captionGap: 2,
  overlayBlur: 2,
} as const;

// Pixels: the table header row's block padding; its inline padding is the cell spacing.
export const docmostTable = {
  headerPaddingY: 8,
} as const;

// Pixels: menu dropdowns and items. Item side padding matches select options.
export const docmostMenu = {
  dropdownPadding: 6,
  itemHeight: 32,
  itemPaddingX: 8,
} as const;

// Pixels: the shared StatusPill. The dot gap matches the kit's status samples.
export const docmostStatusPill = {
  height: 22,
  paddingStart: 7,
  paddingEnd: 8,
  dotSize: 6,
  dotGap: 6,
} as const;

// Pixels: the shared Tag.
export const docmostTag = {
  height: 20,
  paddingX: 6,
  iconSize: 12,
} as const;

// Pixels: the segmented control at xs, sm and unsized. Item side padding is Mantine's sm.
export const docmostSegmented = {
  trackPadding: 3,
  itemHeight: 28,
  itemPaddingX: 10,
  countSize: 12,
} as const;

// Pixels, on a 4px grid.
export const docmostSpacing = {
  label: 6,
  field: 16,
  section: 20,
  modal: 20,
  card: 16,
  cell: 12,
  cellEdge: 20,
} as const;

// Pixels: input ring, outline width and outline offset.
export const docmostFocus = {
  ring: 3,
  outline: 2,
  offset: 2,
} as const;

export const docmostIcon = {
  stroke: 1.75,
  strokeEmpty: 1.5,
  size: 16,
  // Icon-only buttons (ActionIcon, CloseButton) at their default size.
  buttonSize: 32,
} as const;
