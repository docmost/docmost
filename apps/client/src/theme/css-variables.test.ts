import { createTheme, mergeMantineTheme, DEFAULT_THEME, rem, v8CssVariablesResolver } from "@mantine/core";
import type { CSSVariablesResolver } from "@mantine/core";
import { withDocmostCssVariables } from "./css-variables";
import { docmostDarkScale, docmostDarkShadows, docmostMantineRemaps, docmostShadows } from "./tokens";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

const base: CSSVariablesResolver = () => ({
  variables: { "--input-error-size": "1rem" },
  light: { "--mantine-color-dimmed": "#4b5563", "--mantine-color-error": "red" },
  dark: { "--mantine-color-placeholder": "#9a9a9a" },
});

const resolved = withDocmostCssVariables(base)(theme);

describe("withDocmostCssVariables", () => {
  it("keeps every variable of the base resolver except the remaps", () => {
    const original = base(theme);
    for (const scheme of ["variables", "light", "dark"] as const) {
      for (const [name, value] of Object.entries(original[scheme])) {
        if (scheme !== "variables" && name in docmostMantineRemaps) continue;
        expect(resolved[scheme][name]).toBe(value);
      }
    }
  });

  it("remaps Mantine semantic colors in both schemes", () => {
    expect(resolved.light["--mantine-color-text"]).toBe("#111318");
    expect(resolved.light["--mantine-color-dimmed"]).toBe("#5b616e");
    expect(resolved.light["--mantine-color-default-border"]).toBe("#e3e5e9");
    expect(resolved.light["--mantine-color-default-hover"]).toBe("#f8f9fb");
    expect(resolved.light["--mantine-color-error"]).toBe("#bc2727");
    expect(resolved.light["--mantine-primary-color-filled"]).toBe("#0b60d8");
    expect(resolved.light["--mantine-primary-color-filled-hover"]).toBe("#0a55c0");
    expect(resolved.light["--mantine-color-placeholder"]).toBe("#6b7280");
    expect(resolved.light["--mantine-color-anchor"]).toBe("#0b60d8");
    expect(resolved.dark["--mantine-color-text"]).toBe("#e4e6ea");
    expect(resolved.dark["--mantine-color-dimmed"]).toBe("#9ba0a9");
    expect(resolved.dark["--mantine-color-placeholder"]).toBe("#8a8f98");
    expect(resolved.dark["--mantine-color-default-border"]).toBe("rgba(255, 255, 255, 0.1)");
    expect(resolved.dark["--mantine-color-default-hover"]).toBe("#25272b");
    expect(resolved.dark["--mantine-color-error"]).toBe("#e3807f");
    expect(resolved.dark["--mantine-primary-color-filled"]).toBe("#1a6ae6");
    expect(resolved.dark["--mantine-primary-color-filled-hover"]).toBe("#1863d6");
    expect(resolved.dark["--mantine-color-anchor"]).toBe("#5b9bf8");
  });

  it("puts dark filled blue and red text on the dark accent and error colors, leaving light to Mantine", () => {
    expect(resolved.dark["--mantine-color-blue-filled"]).toBe("#1a6ae6");
    expect(resolved.dark["--mantine-color-blue-filled-hover"]).toBe("#1863d6");
    expect(resolved.dark["--mantine-color-red-text"]).toBe("#e3807f");
    expect(resolved.light["--mantine-color-blue-filled"]).toBeUndefined();
    expect(resolved.light["--mantine-color-blue-filled-hover"]).toBeUndefined();
    expect(resolved.light["--mantine-color-red-text"]).toBeUndefined();
  });

  it("adds Docmost colors and shadows to the light scheme", () => {
    expect(resolved.light["--dds-accent"]).toBe("#0b60d8");
    expect(resolved.light["--dds-text-secondary"]).toBe("#5b616e");
    expect(resolved.light["--dds-field-border"]).toBe("#d4d7dd");
    expect(resolved.light["--dds-readonly-bg"]).toBe("#f6f7f9");
    expect(resolved.light["--dds-status-yellow-bg"]).toBe("#fdf3cf");
    expect(resolved.light["--dds-status-yellow-text"]).toBe("#6b5300");
    expect(resolved.light["--dds-shadow-modal"]).toBe(
      "0 0 0 1px rgba(17, 19, 24, 0.06), 0 24px 48px -12px rgba(17, 19, 24, 0.28)",
    );
    expect(resolved.light["--dds-shadow-button-primary"]).toBe(
      "0 1px 2px rgba(11, 96, 216, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
    );
    expect(resolved.light["--dds-destructive-hover"]).toBe("rgba(188, 39, 39, 0.06)");
  });

  it("adds a red status color from the error text on the destructive hover tint", () => {
    expect(resolved.light["--dds-status-red-bg"]).toBe("rgba(188, 39, 39, 0.06)");
    expect(resolved.light["--dds-status-red-text"]).toBe("#bc2727");
  });

  it("adds the same Docmost colors, status colors and shadows to both schemes", () => {
    const docmostNames = (scheme: Record<string, string>) =>
      Object.keys(scheme)
        .filter((name) => name.startsWith("--dds-"))
        .sort();
    expect(docmostNames(resolved.dark)).toEqual(docmostNames(resolved.light));
    expect(resolved.light["--dds-accent-text"]).toBe("#0b60d8");
    expect(resolved.dark["--dds-accent-text"]).toBe("#5b9bf8");
    expect(resolved.dark["--dds-panel"]).toBe("#1f2125");
    expect(resolved.dark["--dds-hover-secondary"]).toBe("#25272b");
    expect(resolved.dark["--dds-line-section"]).toBe("rgba(255, 255, 255, 0.08)");
    expect(resolved.dark["--dds-status-red-bg"]).toBe("rgba(227, 128, 127, 0.12)");
    expect(resolved.dark["--dds-status-red-text"]).toBe("#e3807f");
    expect(resolved.dark["--dds-shadow-modal"]).toBe(
      "0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 48px -12px rgba(0, 0, 0, 0.65)",
    );
  });

  it("puts the card, panel, popover and modal shadows on Mantine's xs to lg in both schemes", () => {
    expect(resolved.light["--mantine-shadow-xs"]).toBe(docmostShadows.card);
    expect(resolved.light["--mantine-shadow-sm"]).toBe(docmostShadows.panel);
    expect(resolved.light["--mantine-shadow-md"]).toBe(docmostShadows.popover);
    expect(resolved.light["--mantine-shadow-lg"]).toBe(docmostShadows.modal);
    expect(resolved.light["--mantine-shadow-xl"]).toBeUndefined();
    expect(resolved.dark["--mantine-shadow-xs"]).toBe(docmostDarkShadows.card);
    expect(resolved.dark["--mantine-shadow-sm"]).toBe(docmostDarkShadows.panel);
    expect(resolved.dark["--mantine-shadow-md"]).toBe(docmostDarkShadows.popover);
    expect(resolved.dark["--mantine-shadow-lg"]).toBe(docmostDarkShadows.modal);
    expect(resolved.dark["--mantine-shadow-xl"]).toBeUndefined();
  });

  it("keeps Mantine's shared shadows and dark shades, with graphite shades in dark", () => {
    const original = v8CssVariablesResolver(theme);
    const docmost = withDocmostCssVariables(v8CssVariablesResolver)(theme);
    for (const size of ["xs", "sm", "md", "lg", "xl"]) {
      expect(docmost.variables[`--mantine-shadow-${size}`]).toBe(original.variables[`--mantine-shadow-${size}`]);
    }
    for (let shade = 0; shade < 10; shade++) {
      expect(docmost.variables[`--mantine-color-dark-${shade}`]).toBe(original.variables[`--mantine-color-dark-${shade}`]);
      expect(docmost.light[`--mantine-color-dark-${shade}`]).toBeUndefined();
      expect(docmost.dark[`--mantine-color-dark-${shade}`]).toBe(docmostDarkScale[shade]);
    }
    expect(docmost.dark["--mantine-color-dark-7"]).toBe("#18191c");
  });

  it("adds scheme-independent radius, type, spacing, focus, icon and control height variables", () => {
    expect(resolved.variables["--dds-radius-card"]).toBe(rem(10));
    expect(resolved.variables["--dds-radius-panel"]).toBe(rem(12));
    expect(resolved.variables["--dds-page-title-size"]).toBe(rem(20));
    expect(resolved.variables["--dds-page-title-weight"]).toBe("600");
    expect(resolved.variables["--dds-page-title-line-height"]).toBe("1.3");
    expect(resolved.variables["--dds-page-title-letter-spacing"]).toBe("-0.015em");
    expect(resolved.variables["--dds-label-letter-spacing"]).toBeUndefined();
    expect(resolved.variables["--dds-space-cell-edge"]).toBe(rem(20));
    expect(resolved.variables["--dds-focus-ring"]).toBe(rem(3));
    expect(resolved.variables["--dds-icon-stroke"]).toBe("1.75");
    expect(resolved.variables["--dds-icon-button-size"]).toBe(rem(32));
    expect(resolved.variables["--dds-control-height-xs"]).toBe(rem(32));
    expect(resolved.variables["--dds-control-height-sm"]).toBe(rem(36));
    expect(resolved.variables["--dds-font-family"]).toBe(`"Inter Variable", ${DEFAULT_THEME.fontFamily}`);
    expect(resolved.variables["--dds-font-features"]).toBe("'cv11'");
    expect(resolved.variables["--dds-body-tracking"]).toBe(rem(14 * -0.006));
  });

  it("adds the form field geometry variables", () => {
    expect(resolved.variables["--dds-field-padding-x"]).toBe(rem(12));
    expect(resolved.variables["--dds-field-font-size-xs"]).toBe(rem(13));
    expect(resolved.variables["--dds-field-textarea-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--dds-field-textarea-line-height"]).toBe("1.55");
    expect(resolved.variables["--dds-field-number-controls-width"]).toBe(rem(28));
    expect(resolved.variables["--dds-field-number-chevron-size"]).toBe(rem(12));
  });

  it("adds the select geometry variables", () => {
    expect(resolved.variables["--dds-select-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--dds-select-option-height"]).toBe(rem(32));
    expect(resolved.variables["--dds-select-option-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--dds-select-option-gap"]).toBe(rem(10));
    expect(resolved.variables["--dds-select-group-label-padding-top"]).toBe(rem(10));
    expect(resolved.variables["--dds-select-group-label-padding-bottom"]).toBe(rem(4));
    expect(resolved.variables["--dds-select-empty-font-size"]).toBe(rem(13));
    expect(resolved.variables["--dds-select-empty-padding"]).toBe(rem(8));
    expect(resolved.variables["--dds-select-pill-height"]).toBe(rem(20));
    expect(resolved.variables["--dds-select-pill-remove-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--dds-select-inline-height"]).toBe(rem(30));
  });

  it("adds the search field variables, with the key hint ring in both schemes", () => {
    expect(resolved.variables["--dds-search-padding-start"]).toBe(rem(32));
    expect(resolved.variables["--dds-search-icon-size"]).toBe(rem(15));
    expect(resolved.variables["--dds-search-key-hint-size"]).toBe(rem(18));
    expect(resolved.variables["--dds-search-key-hint-font-size"]).toBe(rem(11));
    expect(resolved.variables["--dds-radius-key-hint"]).toBe(rem(4));
    expect(resolved.light["--dds-key-hint-ring"]).toBe("rgba(17, 19, 24, 0.08)");
    expect(resolved.dark["--dds-key-hint-ring"]).toBe("rgba(255, 255, 255, 0.12)");
  });

  it("adds the checkbox, switch and settings row variables, with the thumb shadow in both schemes", () => {
    expect(resolved.variables["--dds-radius-checkbox"]).toBe(rem(4));
    expect(resolved.variables["--dds-checkbox-size"]).toBe(rem(16));
    expect(resolved.variables["--dds-checkbox-label-gap"]).toBe(rem(10));
    expect(resolved.variables["--dds-switch-width"]).toBe(rem(34));
    expect(resolved.variables["--dds-switch-height"]).toBe(rem(20));
    expect(resolved.variables["--dds-switch-thumb-size"]).toBe(rem(16));
    expect(resolved.variables["--dds-switch-thumb-inset"]).toBe(rem(2));
    expect(resolved.variables["--dds-settings-row-gap"]).toBe(rem(16));
    expect(resolved.variables["--dds-settings-row-text-gap"]).toBe(rem(2));
    expect(resolved.variables["--dds-settings-row-card-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--dds-settings-row-card-padding-x"]).toBe(rem(14));
    expect(resolved.variables["--dds-settings-row-dependent-indent"]).toBe(rem(24));
    expect(resolved.light["--dds-switch-off"]).toBe("#c4c8cf");
    expect(resolved.light["--dds-shadow-switch-thumb"]).toBe("0 1px 2px rgba(17, 19, 24, 0.2)");
    expect(resolved.dark["--dds-shadow-switch-thumb"]).toBe("0 1px 2px rgba(0, 0, 0, 0.5)");
  });

  it("adds the modal geometry variables, with the overlay color in both schemes", () => {
    expect(resolved.variables["--dds-modal-header-padding"]).toBe(rem(16));
    expect(resolved.variables["--dds-modal-footer-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--dds-modal-caption-gap"]).toBe(rem(2));
    expect(resolved.variables["--dds-modal-overlay-blur"]).toBe(rem(2));
    expect(resolved.variables["--dds-modal-header-height"]).toBe(rem(65));
    expect(resolved.variables["--dds-space-modal"]).toBe(rem(20));
    expect(resolved.light["--dds-overlay"]).toBe("rgba(17, 19, 24, 0.36)");
    expect(resolved.dark["--dds-overlay"]).toBe("rgba(0, 0, 0, 0.6)");
  });

  it("adds the table header padding variable next to the cell spacing", () => {
    expect(resolved.variables["--dds-table-header-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--dds-space-cell"]).toBe(rem(12));
  });

  it("adds the menu, status pill and tag geometry variables", () => {
    expect(resolved.variables["--dds-menu-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--dds-menu-item-height"]).toBe(rem(32));
    expect(resolved.variables["--dds-menu-item-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--dds-status-pill-height"]).toBe(rem(22));
    expect(resolved.variables["--dds-status-pill-padding-start"]).toBe(rem(7));
    expect(resolved.variables["--dds-status-pill-padding-end"]).toBe(rem(8));
    expect(resolved.variables["--dds-status-pill-dot-size"]).toBe(rem(6));
    expect(resolved.variables["--dds-status-pill-dot-gap"]).toBe(rem(6));
    expect(resolved.variables["--dds-tag-height"]).toBe(rem(20));
    expect(resolved.variables["--dds-tag-padding-x"]).toBe(rem(6));
    expect(resolved.variables["--dds-tag-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--dds-radius-pill"]).toBe(rem(6));
  });

  it("adds the segmented control geometry variables next to the track radius", () => {
    expect(resolved.variables["--dds-segmented-track-padding"]).toBe(rem(3));
    expect(resolved.variables["--dds-segmented-item-height"]).toBe(rem(28));
    expect(resolved.variables["--dds-segmented-item-padding-x"]).toBe(rem(10));
    expect(resolved.variables["--dds-segmented-count-size"]).toBe(rem(12));
    expect(resolved.variables["--dds-radius-track"]).toBe(rem(9));
  });
});
