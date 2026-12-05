// Layered design tokens (light scheme). Values come from the Layered brief.
import { DEFAULT_THEME } from "@mantine/core";

export const lyColors = {
  canvas: "#f3f4f6",
  panel: "#ffffff",
  text: "#111318",
  textSecondary: "#5b616e",
  textTertiary: "#6b7280",
  accent: "#0b60d8",
  accentHover: "#0a55c0",
  accentRing: "rgba(11, 96, 216, 0.15)",
  lineSection: "#eaecf0",
  lineRow: "#f0f1f4",
  lineHeader: "#eef0f3",
  surfaceSubtle: "#fafbfc",
  // Below the 3:1 non-text contrast WCAG asks of input borders; an open decision in the brief.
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
  // Modal overlay: #111318 at 36%.
  overlay: "rgba(17, 19, 24, 0.36)",
} as const;

// Mantine semantic variables the light scheme takes from Layered colors. The placeholder is
// 4.83:1 on white fields; filled fields are white from the inputs step on.
export const lyMantineRemaps = {
  "--mantine-color-text": "text",
  "--mantine-color-dimmed": "textSecondary",
  "--mantine-color-placeholder": "textTertiary",
  "--mantine-color-default-border": "buttonBorder",
  "--mantine-color-default-hover": "hoverSecondary",
  "--mantine-color-error": "error",
  "--mantine-primary-color-filled": "accent",
  "--mantine-primary-color-filled-hover": "accentHover",
} as const satisfies Record<`--mantine-${string}`, keyof typeof lyColors>;

export type LyStatusColor = "neutral" | "blue" | "violet" | "orange" | "green" | "yellow";

export const lyStatusColors: Record<LyStatusColor, { bg: string; text: string }> = {
  neutral: { bg: "#eef0f3", text: "#5b616e" },
  blue: { bg: "#edf3fd", text: "#0a55c0" },
  violet: { bg: "#f3f0fe", text: "#5b3cc4" },
  orange: { bg: "#fdf1e7", text: "#a63508" },
  green: { bg: "#ebf7ee", text: "#1b5e20" },
  yellow: { bg: "#fdf3cf", text: "#6b5300" },
};

export const lyShadows = {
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

// Mantine shadows the light scheme takes from Layered shadows; xl and the dark scheme keep Mantine's.
export const lyMantineShadows = {
  xs: "card",
  sm: "panel",
  md: "popover",
  lg: "modal",
} as const satisfies Record<"xs" | "sm" | "md" | "lg", keyof typeof lyShadows>;

// Pixels. Avatars stay fully round (Mantine's default).
export const lyRadius = {
  keyHint: 4,
  checkbox: 4,
  pill: 6,
  control: 8,
  track: 9,
  card: 10,
  panel: 12,
} as const;

// Pixels: Mantine's radius scale, with sm as the default radius; xl keeps Mantine's 32.
export const lyRadiusScale = {
  xs: lyRadius.pill,
  sm: lyRadius.control,
  md: lyRadius.card,
  lg: lyRadius.panel,
  xl: 32,
} as const;

export type LyTypeRole = "pageTitle" | "sectionTitle" | "dialogTitle" | "body" | "label" | "caption";

export const lyType: Record<
  LyTypeRole,
  { size: number; weight: number; lineHeight: number; letterSpacing?: string }
> = {
  pageTitle: { size: 20, weight: 600, lineHeight: 1.3, letterSpacing: "-0.015em" },
  sectionTitle: { size: 15, weight: 600, lineHeight: 1.35, letterSpacing: "-0.01em" },
  dialogTitle: { size: 16, weight: 600, lineHeight: 1.35, letterSpacing: "-0.01em" },
  body: { size: 14, weight: 400, lineHeight: 1.45, letterSpacing: "-0.006em" },
  label: { size: 13, weight: 500, lineHeight: 1.45 },
  caption: { size: 12, weight: 400, lineHeight: 1.4 },
};

export const lyFontFamily = "Inter Variable";
export const lyFontFeatures = "'cv11'";
// App UI font: Inter, then today's system stack as the fallback.
export const lyFontStack = `"${lyFontFamily}", ${DEFAULT_THEME.fontFamily}`;
// Editor content keeps today's system stack in this phase.
export const lyEditorFontFamily = DEFAULT_THEME.fontFamily;

// Pixels, by Mantine size: xs for toolbars, sm (the default) for forms.
export const lyControlHeight = {
  xs: 32,
  sm: 36,
} as const;

// Pixels, except the unitless line height: form field parts the shared tokens do not cover.
export const lyField = {
  paddingX: 12,
  fontSizeXs: 13,
  textareaPaddingY: 8,
  textareaLineHeight: 1.55,
  numberControlsWidth: 28,
  numberChevronSize: 12,
} as const;

// Pixels: select-like dropdowns, their options and value pills, and the inline table select.
export const lySelect = {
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
export const lySelectDropdownOffset = 6;

// Pixels: search fields (SearchInput, Combobox.Search) beyond the 32px height and 13px text of an xs field.
export const lySearch = {
  paddingStart: 32,
  iconSize: 15,
  keyHintSize: 18,
  keyHintFontSize: 11,
} as const;

// Pixels: the checkbox box and its gap to the label at xs, sm and unsized.
export const lyCheckbox = {
  size: 16,
  labelGap: 10,
} as const;

// Pixels: the switch track and thumb at xs, sm and unsized; the thumb is inset evenly on the track.
export const lySwitch = {
  width: 34,
  height: 20,
  thumbSize: 16,
} as const;

// Pixels: the shared SettingsRow. The card padding is the brief's; the two gaps are not in the brief.
export const lySettingsRow = {
  gap: 12,
  textGap: 2,
  cardPaddingY: 12,
  cardPaddingX: 14,
} as const;

// Pixels: dialog header (top, end, bottom) and footer (block) padding; the header's start and the footer's
// inline padding are the modal spacing. The caption gap is not in the brief.
export const lyModal = {
  headerPadding: 16,
  footerPaddingY: 12,
  captionGap: 2,
  overlayBlur: 2,
} as const;

// Pixels: the table header row's block padding; its inline padding is the cell spacing.
export const lyTable = {
  headerPaddingY: 8,
} as const;

// Pixels: menu dropdowns and items. The brief gives no item side padding; 8px matches select options.
export const lyMenu = {
  dropdownPadding: 6,
  itemHeight: 32,
  itemPaddingX: 8,
} as const;

// Pixels: the shared StatusPill. The dot gap is not in the brief; 6px matches the kit's status color samples.
export const lyStatusPill = {
  height: 22,
  paddingStart: 7,
  paddingEnd: 8,
  dotSize: 6,
  dotGap: 6,
} as const;

// Pixels: the shared Tag. The icon size is not in the brief.
export const lyTag = {
  height: 20,
  paddingX: 6,
  iconSize: 12,
} as const;

// Pixels: the segmented control at xs, sm and unsized. The brief gives no item side padding; 10px is Mantine's sm.
export const lySegmented = {
  trackPadding: 3,
  itemHeight: 28,
  itemPaddingX: 10,
  countSize: 12,
} as const;

// Pixels, on a 4px grid.
export const lySpacing = {
  label: 6,
  field: 16,
  section: 20,
  modal: 20,
  card: 16,
  cell: 12,
  cellEdge: 20,
} as const;

// Pixels: input ring, outline width and outline offset.
export const lyFocus = {
  ring: 3,
  outline: 2,
  offset: 2,
} as const;

export const lyIcon = {
  stroke: 1.75,
  strokeEmpty: 1.5,
  size: 16,
  // Icon-only buttons (ActionIcon, CloseButton) at their default size.
  buttonSize: 32,
} as const;
