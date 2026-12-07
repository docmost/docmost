import { createTheme, mergeMantineTheme, DEFAULT_THEME, rem, v8CssVariablesResolver } from "@mantine/core";
import type { CSSVariablesResolver } from "@mantine/core";
import { withLayeredCssVariables } from "./css-variables";
import { lyMantineRemaps, lyShadows } from "./tokens";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

const base: CSSVariablesResolver = () => ({
  variables: { "--input-error-size": "1rem" },
  light: { "--mantine-color-dimmed": "#4b5563", "--mantine-color-error": "red" },
  dark: { "--mantine-color-placeholder": "#9a9a9a" },
});

const resolved = withLayeredCssVariables(base)(theme);

describe("withLayeredCssVariables", () => {
  it("keeps every variable of the base resolver except the light-scheme remaps", () => {
    const original = base(theme);
    for (const scheme of ["variables", "light", "dark"] as const) {
      for (const [name, value] of Object.entries(original[scheme])) {
        if (scheme === "light" && name in lyMantineRemaps) continue;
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
    for (const name of Object.keys(lyMantineRemaps)) {
      expect(resolved.dark[name]).toBe(base(theme).dark[name]);
    }
    expect(resolved.dark["--mantine-color-placeholder"]).toBe("#9a9a9a");
  });

  it("adds Layered colors and shadows to the light scheme", () => {
    expect(resolved.light["--ly-accent"]).toBe("#0b60d8");
    expect(resolved.light["--ly-text-secondary"]).toBe("#5b616e");
    expect(resolved.light["--ly-field-border"]).toBe("#d4d7dd");
    expect(resolved.light["--ly-readonly-bg"]).toBe("#f6f7f9");
    expect(resolved.light["--ly-status-yellow-bg"]).toBe("#fdf3cf");
    expect(resolved.light["--ly-status-yellow-text"]).toBe("#6b5300");
    expect(resolved.light["--ly-shadow-modal"]).toBe(
      "0 0 0 1px rgba(17, 19, 24, 0.06), 0 24px 48px -12px rgba(17, 19, 24, 0.28)",
    );
    expect(resolved.light["--ly-shadow-button-primary"]).toBe(
      "0 1px 2px rgba(11, 96, 216, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
    );
    expect(resolved.light["--ly-destructive-hover"]).toBe("rgba(188, 39, 39, 0.06)");
  });

  it("adds a red status color from the error text on the destructive hover tint", () => {
    expect(resolved.light["--ly-status-red-bg"]).toBe("rgba(188, 39, 39, 0.06)");
    expect(resolved.light["--ly-status-red-text"]).toBe("#bc2727");
  });

  it("adds no Layered variable to the dark scheme", () => {
    expect(Object.keys(resolved.dark).filter((name) => name.startsWith("--ly-"))).toEqual([]);
  });

  it("puts the card, panel, popover and modal shadows on Mantine's xs to lg in the light scheme only", () => {
    expect(resolved.light["--mantine-shadow-xs"]).toBe(lyShadows.card);
    expect(resolved.light["--mantine-shadow-sm"]).toBe(lyShadows.panel);
    expect(resolved.light["--mantine-shadow-md"]).toBe(lyShadows.popover);
    expect(resolved.light["--mantine-shadow-lg"]).toBe(lyShadows.modal);
    expect(resolved.light["--mantine-shadow-xl"]).toBeUndefined();
  });

  it("leaves the shared and dark shadows to the base resolver, so dark keeps today's", () => {
    const original = v8CssVariablesResolver(theme);
    const layered = withLayeredCssVariables(v8CssVariablesResolver)(theme);
    for (const size of ["xs", "sm", "md", "lg", "xl"]) {
      expect(layered.variables[`--mantine-shadow-${size}`]).toBe(original.variables[`--mantine-shadow-${size}`]);
    }
    expect(layered.dark).toEqual(original.dark);
  });

  it("adds scheme-independent radius, type, spacing, focus, icon and control height variables", () => {
    expect(resolved.variables["--ly-radius-card"]).toBe(rem(10));
    expect(resolved.variables["--ly-radius-panel"]).toBe(rem(12));
    expect(resolved.variables["--ly-page-title-size"]).toBe(rem(20));
    expect(resolved.variables["--ly-page-title-weight"]).toBe("600");
    expect(resolved.variables["--ly-page-title-line-height"]).toBe("1.3");
    expect(resolved.variables["--ly-page-title-letter-spacing"]).toBe("-0.015em");
    expect(resolved.variables["--ly-label-letter-spacing"]).toBeUndefined();
    expect(resolved.variables["--ly-space-cell-edge"]).toBe(rem(20));
    expect(resolved.variables["--ly-focus-ring"]).toBe(rem(3));
    expect(resolved.variables["--ly-icon-stroke"]).toBe("1.75");
    expect(resolved.variables["--ly-icon-button-size"]).toBe(rem(32));
    expect(resolved.variables["--ly-control-height-xs"]).toBe(rem(32));
    expect(resolved.variables["--ly-control-height-sm"]).toBe(rem(36));
    expect(resolved.variables["--ly-font-family"]).toBe(`"Inter Variable", ${DEFAULT_THEME.fontFamily}`);
    expect(resolved.variables["--ly-editor-font-family"]).toBe(DEFAULT_THEME.fontFamily);
    expect(resolved.variables["--ly-font-features"]).toBe("'cv11'");
    expect(resolved.variables["--ly-body-tracking"]).toBe(rem(14 * -0.006));
  });

  it("adds the form field geometry variables", () => {
    expect(resolved.variables["--ly-field-padding-x"]).toBe(rem(12));
    expect(resolved.variables["--ly-field-font-size-xs"]).toBe(rem(13));
    expect(resolved.variables["--ly-field-textarea-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--ly-field-textarea-line-height"]).toBe("1.55");
    expect(resolved.variables["--ly-field-number-controls-width"]).toBe(rem(28));
    expect(resolved.variables["--ly-field-number-chevron-size"]).toBe(rem(12));
  });

  it("adds the select geometry variables", () => {
    expect(resolved.variables["--ly-select-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--ly-select-option-height"]).toBe(rem(32));
    expect(resolved.variables["--ly-select-option-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--ly-select-option-gap"]).toBe(rem(10));
    expect(resolved.variables["--ly-select-group-label-padding-top"]).toBe(rem(10));
    expect(resolved.variables["--ly-select-group-label-padding-bottom"]).toBe(rem(4));
    expect(resolved.variables["--ly-select-empty-font-size"]).toBe(rem(13));
    expect(resolved.variables["--ly-select-empty-padding"]).toBe(rem(8));
    expect(resolved.variables["--ly-select-pill-height"]).toBe(rem(20));
    expect(resolved.variables["--ly-select-pill-remove-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--ly-select-inline-height"]).toBe(rem(30));
  });

  it("adds the search field variables, with the key hint ring in the light scheme only", () => {
    expect(resolved.variables["--ly-search-padding-start"]).toBe(rem(32));
    expect(resolved.variables["--ly-search-icon-size"]).toBe(rem(15));
    expect(resolved.variables["--ly-search-key-hint-size"]).toBe(rem(18));
    expect(resolved.variables["--ly-search-key-hint-font-size"]).toBe(rem(11));
    expect(resolved.variables["--ly-radius-key-hint"]).toBe(rem(4));
    expect(resolved.light["--ly-key-hint-ring"]).toBe("rgba(17, 19, 24, 0.08)");
    expect(resolved.dark["--ly-key-hint-ring"]).toBeUndefined();
  });

  it("adds the checkbox, switch and settings row variables, with the thumb shadow in the light scheme only", () => {
    expect(resolved.variables["--ly-radius-checkbox"]).toBe(rem(4));
    expect(resolved.variables["--ly-checkbox-size"]).toBe(rem(16));
    expect(resolved.variables["--ly-checkbox-label-gap"]).toBe(rem(10));
    expect(resolved.variables["--ly-switch-width"]).toBe(rem(34));
    expect(resolved.variables["--ly-switch-height"]).toBe(rem(20));
    expect(resolved.variables["--ly-switch-thumb-size"]).toBe(rem(16));
    expect(resolved.variables["--ly-switch-thumb-inset"]).toBe(rem(2));
    expect(resolved.variables["--ly-settings-row-gap"]).toBe(rem(16));
    expect(resolved.variables["--ly-settings-row-text-gap"]).toBe(rem(2));
    expect(resolved.variables["--ly-settings-row-card-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--ly-settings-row-card-padding-x"]).toBe(rem(14));
    expect(resolved.variables["--ly-settings-row-dependent-indent"]).toBe(rem(24));
    expect(resolved.light["--ly-switch-off"]).toBe("#c4c8cf");
    expect(resolved.light["--ly-shadow-switch-thumb"]).toBe("0 1px 2px rgba(17, 19, 24, 0.2)");
    expect(resolved.dark["--ly-shadow-switch-thumb"]).toBeUndefined();
  });

  it("adds the modal geometry variables, with the overlay color in the light scheme only", () => {
    expect(resolved.variables["--ly-modal-header-padding"]).toBe(rem(16));
    expect(resolved.variables["--ly-modal-footer-padding-y"]).toBe(rem(12));
    expect(resolved.variables["--ly-modal-caption-gap"]).toBe(rem(2));
    expect(resolved.variables["--ly-modal-overlay-blur"]).toBe(rem(2));
    expect(resolved.variables["--ly-modal-header-height"]).toBe(rem(65));
    expect(resolved.variables["--ly-space-modal"]).toBe(rem(20));
    expect(resolved.light["--ly-overlay"]).toBe("rgba(17, 19, 24, 0.36)");
    expect(resolved.dark["--ly-overlay"]).toBeUndefined();
  });

  it("adds the table header padding variable next to the cell spacing", () => {
    expect(resolved.variables["--ly-table-header-padding-y"]).toBe(rem(8));
    expect(resolved.variables["--ly-space-cell"]).toBe(rem(12));
  });

  it("adds the menu, status pill and tag geometry variables", () => {
    expect(resolved.variables["--ly-menu-dropdown-padding"]).toBe(rem(6));
    expect(resolved.variables["--ly-menu-item-height"]).toBe(rem(32));
    expect(resolved.variables["--ly-menu-item-padding-x"]).toBe(rem(8));
    expect(resolved.variables["--ly-status-pill-height"]).toBe(rem(22));
    expect(resolved.variables["--ly-status-pill-padding-start"]).toBe(rem(7));
    expect(resolved.variables["--ly-status-pill-padding-end"]).toBe(rem(8));
    expect(resolved.variables["--ly-status-pill-dot-size"]).toBe(rem(6));
    expect(resolved.variables["--ly-status-pill-dot-gap"]).toBe(rem(6));
    expect(resolved.variables["--ly-tag-height"]).toBe(rem(20));
    expect(resolved.variables["--ly-tag-padding-x"]).toBe(rem(6));
    expect(resolved.variables["--ly-tag-icon-size"]).toBe(rem(12));
    expect(resolved.variables["--ly-radius-pill"]).toBe(rem(6));
  });

  it("adds the segmented control geometry variables next to the track radius", () => {
    expect(resolved.variables["--ly-segmented-track-padding"]).toBe(rem(3));
    expect(resolved.variables["--ly-segmented-item-height"]).toBe(rem(28));
    expect(resolved.variables["--ly-segmented-item-padding-x"]).toBe(rem(10));
    expect(resolved.variables["--ly-segmented-count-size"]).toBe(rem(12));
    expect(resolved.variables["--ly-radius-track"]).toBe(rem(9));
  });
});
