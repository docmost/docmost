import { createTheme, mergeMantineTheme, DEFAULT_THEME, rem, v8CssVariablesResolver } from "@mantine/core";
import type { CSSVariablesResolver } from "@mantine/core";
import { withDocmostCssVariables } from "./css-variables";
import { docmostMantineRemaps, docmostShadows } from "./tokens";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

const base: CSSVariablesResolver = () => ({
  variables: { "--input-error-size": "1rem" },
  light: { "--mantine-color-dimmed": "#4b5563", "--mantine-color-error": "red" },
  dark: { "--mantine-color-placeholder": "#9a9a9a" },
});

const resolved = withDocmostCssVariables(base)(theme);

describe("withDocmostCssVariables", () => {
  it("keeps every variable of the base resolver except the light-scheme remaps", () => {
    const original = base(theme);
    for (const scheme of ["variables", "light", "dark"] as const) {
      for (const [name, value] of Object.entries(original[scheme])) {
        if (scheme === "light" && name in docmostMantineRemaps) continue;
        expect(resolved[scheme][name]).toBe(value);
      }
    }
  });

  it("remaps Mantine semantic colors in the light scheme only", () => {
    expect(resolved.light["--mantine-color-text"]).toBe("#111318");
    expect(resolved.light["--mantine-color-dimmed"]).toBe("#5b616e");
    expect(resolved.light["--mantine-color-default-border"]).toBe("#e3e5e9");
    expect(resolved.light["--mantine-color-default-hover"]).toBe("#f8f9fb");
    expect(resolved.light["--mantine-color-error"]).toBe("#bc2727");
    expect(resolved.light["--mantine-primary-color-filled"]).toBe("#0b60d8");
    expect(resolved.light["--mantine-primary-color-filled-hover"]).toBe("#0a55c0");
    expect(resolved.light["--mantine-color-placeholder"]).toBe("#6b7280");
    for (const name of Object.keys(docmostMantineRemaps)) {
      expect(resolved.dark[name]).toBe(base(theme).dark[name]);
    }
    expect(resolved.dark["--mantine-color-placeholder"]).toBe("#9a9a9a");
  });

  it("adds Docmost colors and shadows to the light scheme", () => {
    expect(resolved.light["--docmost-accent"]).toBe("#0b60d8");
    expect(resolved.light["--docmost-text-secondary"]).toBe("#5b616e");
    expect(resolved.light["--docmost-field-border"]).toBe("#d4d7dd");
    expect(resolved.light["--docmost-readonly-bg"]).toBe("#f6f7f9");
    expect(resolved.light["--docmost-status-yellow-bg"]).toBe("#fdf3cf");
    expect(resolved.light["--docmost-status-yellow-text"]).toBe("#6b5300");
    expect(resolved.light["--docmost-shadow-modal"]).toBe(
      "0 0 0 1px rgba(17, 19, 24, 0.06), 0 24px 48px -12px rgba(17, 19, 24, 0.28)",
    );
    expect(resolved.light["--docmost-shadow-button-primary"]).toBe(
      "0 1px 2px rgba(11, 96, 216, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
    );
    expect(resolved.light["--docmost-destructive-hover"]).toBe("rgba(188, 39, 39, 0.06)");
  });

  it("adds a red status color from the error text on the destructive hover tint", () => {
    expect(resolved.light["--docmost-status-red-bg"]).toBe("rgba(188, 39, 39, 0.06)");
    expect(resolved.light["--docmost-status-red-text"]).toBe("#bc2727");
  });

  it("adds no Docmost variable to the dark scheme", () => {
    expect(Object.keys(resolved.dark).filter((name) => name.startsWith("--docmost-"))).toEqual([]);
  });

  it("puts the card, panel, popover and modal shadows on Mantine's xs to lg in the light scheme only", () => {
    expect(resolved.light["--mantine-shadow-xs"]).toBe(docmostShadows.card);
    expect(resolved.light["--mantine-shadow-sm"]).toBe(docmostShadows.panel);
    expect(resolved.light["--mantine-shadow-md"]).toBe(docmostShadows.popover);
    expect(resolved.light["--mantine-shadow-lg"]).toBe(docmostShadows.modal);
    expect(resolved.light["--mantine-shadow-xl"]).toBeUndefined();
  });

  it("leaves the shared and dark shadows to the base resolver, so dark keeps today's", () => {
    const original = v8CssVariablesResolver(theme);
    const docmost = withDocmostCssVariables(v8CssVariablesResolver)(theme);
    for (const size of ["xs", "sm", "md", "lg", "xl"]) {
      expect(docmost.variables[`--mantine-shadow-${size}`]).toBe(original.variables[`--mantine-shadow-${size}`]);
    }
    expect(docmost.dark).toEqual(original.dark);
  });

  it("adds scheme-independent radius, type, spacing, focus, icon and control height variables", () => {
    expect(resolved.variables["--docmost-radius-card"]).toBe(rem(10));
    expect(resolved.variables["--docmost-radius-panel"]).toBe(rem(12));
    expect(resolved.variables["--docmost-page-title-size"]).toBe(rem(20));
    expect(resolved.variables["--docmost-page-title-weight"]).toBe("600");
    expect(resolved.variables["--docmost-page-title-line-height"]).toBe("1.3");
    expect(resolved.variables["--docmost-page-title-letter-spacing"]).toBe("-0.015em");
    expect(resolved.variables["--docmost-label-letter-spacing"]).toBeUndefined();
    expect(resolved.variables["--docmost-space-cell-edge"]).toBe(rem(20));
    expect(resolved.variables["--docmost-focus-ring"]).toBe(rem(3));
    expect(resolved.variables["--docmost-icon-stroke"]).toBe("1.75");
    expect(resolved.variables["--docmost-icon-button-size"]).toBe(rem(32));
    expect(resolved.variables["--docmost-control-height-xs"]).toBe(rem(32));
    expect(resolved.variables["--docmost-control-height-sm"]).toBe(rem(36));
    expect(resolved.variables["--docmost-font-family"]).toBe(`"Inter Variable", ${DEFAULT_THEME.fontFamily}`);
    expect(resolved.variables["--docmost-font-features"]).toBe("'cv11'");
    expect(resolved.variables["--docmost-body-tracking"]).toBe(rem(14 * -0.006));
  });

  it("adds the form field geometry variables", () => {
    expect(resolved.variables["--docmost-field-padding-x"]).toBe(rem(12));
    expect(resolved.variables["--docmost-field-font-size-xs"]).toBe(rem(13));
    expect(resolved.variables["--docmost-field-textarea-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--docmost-field-textarea-line-height"]).toBe("1.55");
    expect(resolved.variables["--docmost-field-number-controls-width"]).toBe(rem(28));
    expect(resolved.variables["--docmost-field-number-chevron-size"]).toBe(rem(12));
  });

  it("adds the select geometry variables", () => {
    expect(resolved.variables["--docmost-select-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--docmost-select-option-height"]).toBe(rem(32));
    expect(resolved.variables["--docmost-select-option-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--docmost-select-option-gap"]).toBe(rem(10));
    expect(resolved.variables["--docmost-select-group-label-padding-top"]).toBe(rem(10));
    expect(resolved.variables["--docmost-select-group-label-padding-bottom"]).toBe(rem(4));
    expect(resolved.variables["--docmost-select-empty-font-size"]).toBe(rem(13));
    expect(resolved.variables["--docmost-select-empty-padding"]).toBe(rem(8));
    expect(resolved.variables["--docmost-select-pill-height"]).toBe(rem(20));
    expect(resolved.variables["--docmost-select-pill-remove-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--docmost-select-inline-height"]).toBe(rem(30));
  });

  it("adds the search field variables, with the key hint ring in the light scheme only", () => {
    expect(resolved.variables["--docmost-search-padding-start"]).toBe(rem(32));
    expect(resolved.variables["--docmost-search-icon-size"]).toBe(rem(15));
    expect(resolved.variables["--docmost-search-key-hint-size"]).toBe(rem(18));
    expect(resolved.variables["--docmost-search-key-hint-font-size"]).toBe(rem(11));
    expect(resolved.variables["--docmost-radius-key-hint"]).toBe(rem(4));
    expect(resolved.light["--docmost-key-hint-ring"]).toBe("rgba(17, 19, 24, 0.08)");
    expect(resolved.dark["--docmost-key-hint-ring"]).toBeUndefined();
  });

  it("adds the checkbox, switch and settings row variables, with the thumb shadow in the light scheme only", () => {
    expect(resolved.variables["--docmost-radius-checkbox"]).toBe(rem(4));
    expect(resolved.variables["--docmost-checkbox-size"]).toBe(rem(16));
    expect(resolved.variables["--docmost-checkbox-label-gap"]).toBe(rem(10));
    expect(resolved.variables["--docmost-switch-width"]).toBe(rem(34));
    expect(resolved.variables["--docmost-switch-height"]).toBe(rem(20));
    expect(resolved.variables["--docmost-switch-thumb-size"]).toBe(rem(16));
    expect(resolved.variables["--docmost-switch-thumb-inset"]).toBe(rem(2));
    expect(resolved.variables["--docmost-settings-row-gap"]).toBe(rem(16));
    expect(resolved.variables["--docmost-settings-row-text-gap"]).toBe(rem(2));
    expect(resolved.variables["--docmost-settings-row-card-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--docmost-settings-row-card-padding-x"]).toBe(rem(14));
    expect(resolved.variables["--docmost-settings-row-dependent-indent"]).toBe(rem(24));
    expect(resolved.light["--docmost-switch-off"]).toBe("#c4c8cf");
    expect(resolved.light["--docmost-shadow-switch-thumb"]).toBe("0 1px 2px rgba(17, 19, 24, 0.2)");
    expect(resolved.dark["--docmost-shadow-switch-thumb"]).toBeUndefined();
  });

  it("adds the modal geometry variables, with the overlay color in the light scheme only", () => {
    expect(resolved.variables["--docmost-modal-header-padding"]).toBe(rem(16));
    expect(resolved.variables["--docmost-modal-footer-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--docmost-modal-caption-gap"]).toBe(rem(2));
    expect(resolved.variables["--docmost-modal-overlay-blur"]).toBe(rem(2));
    expect(resolved.variables["--docmost-modal-header-height"]).toBe(rem(65));
    expect(resolved.variables["--docmost-space-modal"]).toBe(rem(20));
    expect(resolved.light["--docmost-overlay"]).toBe("rgba(17, 19, 24, 0.36)");
    expect(resolved.dark["--docmost-overlay"]).toBeUndefined();
  });

  it("adds the table header padding variable next to the cell spacing", () => {
    expect(resolved.variables["--docmost-table-header-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--docmost-space-cell"]).toBe(rem(12));
  });

  it("adds the menu, status pill and tag geometry variables", () => {
    expect(resolved.variables["--docmost-menu-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--docmost-menu-item-height"]).toBe(rem(32));
    expect(resolved.variables["--docmost-menu-item-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--docmost-status-pill-height"]).toBe(rem(22));
    expect(resolved.variables["--docmost-status-pill-padding-start"]).toBe(rem(7));
    expect(resolved.variables["--docmost-status-pill-padding-end"]).toBe(rem(8));
    expect(resolved.variables["--docmost-status-pill-dot-size"]).toBe(rem(6));
    expect(resolved.variables["--docmost-status-pill-dot-gap"]).toBe(rem(6));
    expect(resolved.variables["--docmost-tag-height"]).toBe(rem(20));
    expect(resolved.variables["--docmost-tag-padding-x"]).toBe(rem(6));
    expect(resolved.variables["--docmost-tag-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--docmost-radius-pill"]).toBe(rem(6));
  });

  it("adds the segmented control geometry variables next to the track radius", () => {
    expect(resolved.variables["--docmost-segmented-track-padding"]).toBe(rem(3));
    expect(resolved.variables["--docmost-segmented-item-height"]).toBe(rem(28));
    expect(resolved.variables["--docmost-segmented-item-padding-x"]).toBe(rem(10));
    expect(resolved.variables["--docmost-segmented-count-size"]).toBe(rem(12));
    expect(resolved.variables["--docmost-radius-track"]).toBe(rem(9));
  });
});
