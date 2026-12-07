import { createTheme, DEFAULT_THEME, mergeMantineTheme, rem } from "@mantine/core";
import { docmostButtonColors, docmostButtonRole, docmostButtonSize } from "./button-colors";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

describe("docmostButtonRole", () => {
  it("makes filled the primary role in the primary color only", () => {
    expect(docmostButtonRole({ theme })).toBe("primary");
    expect(docmostButtonRole({ theme, variant: "filled" })).toBe("primary");
    expect(docmostButtonRole({ theme, color: "blue" })).toBe("primary");
    expect(docmostButtonRole({ theme, variant: "filled", color: "red" })).toBeNull();
    expect(docmostButtonRole({ theme, variant: "filled", color: "dark" })).toBeNull();
  });

  it("reads the primary color from the theme", () => {
    const violet = mergeMantineTheme(DEFAULT_THEME, createTheme({ primaryColor: "violet" }));
    expect(docmostButtonRole({ theme: violet })).toBe("primary");
    expect(docmostButtonRole({ theme: violet, color: "blue" })).toBeNull();
    expect(docmostButtonRole({ theme: violet, variant: "subtle" })).toBe("ghostAccent");
  });

  it("makes default the secondary role whatever the color", () => {
    expect(docmostButtonRole({ theme, variant: "default" })).toBe("secondary");
    expect(docmostButtonRole({ theme, variant: "default", color: "red" })).toBe("secondary");
  });

  it("splits subtle into neutral, accent and destructive ghosts", () => {
    expect(docmostButtonRole({ theme, variant: "subtle", color: "gray" })).toBe("ghost");
    expect(docmostButtonRole({ theme, variant: "subtle", color: "dark" })).toBe("ghost");
    expect(docmostButtonRole({ theme, variant: "subtle" })).toBe("ghostAccent");
    expect(docmostButtonRole({ theme, variant: "subtle", color: "blue" })).toBe("ghostAccent");
    expect(docmostButtonRole({ theme, variant: "subtle", color: "red" })).toBe("ghostDestructive");
    expect(docmostButtonRole({ theme, variant: "subtle", color: "teal" })).toBeNull();
    expect(docmostButtonRole({ theme, variant: "subtle", color: "gray.7" })).toBeNull();
  });

  it("leaves light, outline, transparent, white and gradient to Mantine", () => {
    for (const variant of ["light", "outline", "transparent", "white", "gradient"]) {
      expect(docmostButtonRole({ theme, variant })).toBeNull();
      expect(docmostButtonRole({ theme, variant, color: "gray" })).toBeNull();
      expect(docmostButtonRole({ theme, variant, color: "red" })).toBeNull();
    }
  });
});

describe("docmostButtonColors", () => {
  it("gives primary the accent, with today's blue as the fallback", () => {
    for (const kind of ["button", "icon"] as const) {
      expect(docmostButtonColors({ theme }, kind)).toEqual({
        background: "var(--docmost-accent, var(--mantine-color-blue-filled))",
        hover: "var(--docmost-accent-hover, var(--mantine-color-blue-filled-hover))",
      });
    }
  });

  it("gives secondary the panel, button border and text; icons take the tertiary color", () => {
    expect(docmostButtonColors({ theme, variant: "default" }, "button")).toEqual({
      background: "var(--docmost-panel, var(--mantine-color-default))",
      hover: "var(--docmost-hover-secondary, var(--mantine-color-default-hover))",
      color: "var(--docmost-text, var(--mantine-color-default-color))",
      border: `${rem(1)} solid var(--docmost-button-border, var(--mantine-color-default-border))`,
    });
    expect(docmostButtonColors({ theme, variant: "default" }, "icon").color).toBe(
      "var(--docmost-text-tertiary, var(--mantine-color-default-color))",
    );
  });

  it("gives neutral ghosts the ghost hover with text labels and tertiary icons", () => {
    expect(docmostButtonColors({ theme, variant: "subtle", color: "gray" }, "button")).toEqual({
      hover: "var(--docmost-hover-ghost, var(--mantine-color-gray-light-hover))",
      color: "var(--docmost-text, var(--mantine-color-gray-light-color))",
    });
    expect(docmostButtonColors({ theme, variant: "subtle", color: "dark" }, "icon")).toEqual({
      hover: "var(--docmost-hover-ghost, var(--mantine-color-dark-light-hover))",
      color: "var(--docmost-text-tertiary, var(--mantine-color-dark-light-color))",
    });
  });

  it("keeps the accent on primary-color ghost buttons; icon buttons take the tertiary icon", () => {
    expect(docmostButtonColors({ theme, variant: "subtle" }, "button")).toEqual({
      hover: "var(--docmost-hover-ghost, var(--mantine-color-blue-light-hover))",
      color: "var(--docmost-accent, var(--mantine-color-blue-light-color))",
    });
    expect(docmostButtonColors({ theme, variant: "subtle" }, "icon")).toEqual({
      hover: "var(--docmost-hover-ghost, var(--mantine-color-blue-light-hover))",
      color: "var(--docmost-text-tertiary, var(--mantine-color-blue-light-color))",
    });
  });

  it("gives red ghosts the error color and the destructive hover", () => {
    for (const kind of ["button", "icon"] as const) {
      expect(docmostButtonColors({ theme, variant: "subtle", color: "red" }, kind)).toEqual({
        hover: "var(--docmost-destructive-hover, var(--mantine-color-red-light-hover))",
        color: "var(--docmost-error, var(--mantine-color-red-light-color))",
      });
    }
  });

  it("takes each fallback from the theme's variant color resolver", () => {
    const custom = mergeMantineTheme(
      DEFAULT_THEME,
      createTheme({
        variantColorResolver: () => ({ background: "bg", hover: "hover", color: "fg", border: "bd" }),
      }),
    );
    expect(docmostButtonColors({ theme: custom }, "button")).toEqual({
      background: "var(--docmost-accent, bg)",
      hover: "var(--docmost-accent-hover, hover)",
    });
    expect(docmostButtonColors({ theme: custom, variant: "subtle", color: "gray" }, "icon")).toEqual({
      hover: "var(--docmost-hover-ghost, hover)",
      color: "var(--docmost-text-tertiary, fg)",
    });
  });

  it("returns nothing outside the Docmost roles", () => {
    expect(docmostButtonColors({ theme, variant: "filled", color: "red" }, "button")).toEqual({});
    expect(docmostButtonColors({ theme, variant: "light" }, "icon")).toEqual({});
    expect(docmostButtonColors({ theme, variant: "subtle", color: "teal" }, "icon")).toEqual({});
  });
});

describe("docmostButtonSize", () => {
  it("makes xs the 32px / 13px toolbar size", () => {
    expect(docmostButtonSize("xs")).toEqual({
      "--button-height": "var(--docmost-control-height-xs)",
      "--button-fz": "var(--docmost-label-size)",
    });
  });

  it("leaves sm, already 36px / 14px, and every other size to Mantine", () => {
    for (const size of [undefined, "sm", "md", "lg", "compact-xs", "compact-sm"]) {
      expect(docmostButtonSize(size)).toEqual({});
    }
  });
});
