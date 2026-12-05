import { createTheme, DEFAULT_THEME, mergeMantineTheme, rem } from "@mantine/core";
import {
  layeredButtonColors,
  layeredButtonRole,
  layeredButtonSize,
  layeredControlRadius,
} from "./button-colors";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

describe("layeredButtonRole", () => {
  it("makes filled the primary role in the primary color only", () => {
    expect(layeredButtonRole({ theme })).toBe("primary");
    expect(layeredButtonRole({ theme, variant: "filled" })).toBe("primary");
    expect(layeredButtonRole({ theme, color: "blue" })).toBe("primary");
    expect(layeredButtonRole({ theme, variant: "filled", color: "red" })).toBeNull();
    expect(layeredButtonRole({ theme, variant: "filled", color: "dark" })).toBeNull();
  });

  it("reads the primary color from the theme", () => {
    const violet = mergeMantineTheme(DEFAULT_THEME, createTheme({ primaryColor: "violet" }));
    expect(layeredButtonRole({ theme: violet })).toBe("primary");
    expect(layeredButtonRole({ theme: violet, color: "blue" })).toBeNull();
    expect(layeredButtonRole({ theme: violet, variant: "subtle" })).toBe("ghostAccent");
  });

  it("makes default the secondary role whatever the color", () => {
    expect(layeredButtonRole({ theme, variant: "default" })).toBe("secondary");
    expect(layeredButtonRole({ theme, variant: "default", color: "red" })).toBe("secondary");
  });

  it("splits subtle into neutral, accent and destructive ghosts", () => {
    expect(layeredButtonRole({ theme, variant: "subtle", color: "gray" })).toBe("ghost");
    expect(layeredButtonRole({ theme, variant: "subtle", color: "dark" })).toBe("ghost");
    expect(layeredButtonRole({ theme, variant: "subtle" })).toBe("ghostAccent");
    expect(layeredButtonRole({ theme, variant: "subtle", color: "blue" })).toBe("ghostAccent");
    expect(layeredButtonRole({ theme, variant: "subtle", color: "red" })).toBe("ghostDestructive");
    expect(layeredButtonRole({ theme, variant: "subtle", color: "teal" })).toBeNull();
    expect(layeredButtonRole({ theme, variant: "subtle", color: "gray.7" })).toBeNull();
  });

  it("leaves light, outline, transparent, white and gradient to Mantine", () => {
    for (const variant of ["light", "outline", "transparent", "white", "gradient"]) {
      expect(layeredButtonRole({ theme, variant })).toBeNull();
      expect(layeredButtonRole({ theme, variant, color: "gray" })).toBeNull();
      expect(layeredButtonRole({ theme, variant, color: "red" })).toBeNull();
    }
  });
});

describe("layeredButtonColors", () => {
  it("gives primary the accent, with today's blue as the fallback", () => {
    for (const kind of ["button", "icon"] as const) {
      expect(layeredButtonColors({ theme }, kind)).toEqual({
        background: "var(--ly-accent, var(--mantine-color-blue-filled))",
        hover: "var(--ly-accent-hover, var(--mantine-color-blue-filled-hover))",
      });
    }
  });

  it("gives secondary the panel, button border and text; icons take the tertiary color", () => {
    expect(layeredButtonColors({ theme, variant: "default" }, "button")).toEqual({
      background: "var(--ly-panel, var(--mantine-color-default))",
      hover: "var(--ly-hover-secondary, var(--mantine-color-default-hover))",
      color: "var(--ly-text, var(--mantine-color-default-color))",
      border: `${rem(1)} solid var(--ly-button-border, var(--mantine-color-default-border))`,
    });
    expect(layeredButtonColors({ theme, variant: "default" }, "icon").color).toBe(
      "var(--ly-text-tertiary, var(--mantine-color-default-color))",
    );
  });

  it("gives neutral ghosts the ghost hover with text labels and tertiary icons", () => {
    expect(layeredButtonColors({ theme, variant: "subtle", color: "gray" }, "button")).toEqual({
      hover: "var(--ly-hover-ghost, var(--mantine-color-gray-light-hover))",
      color: "var(--ly-text, var(--mantine-color-gray-light-color))",
    });
    expect(layeredButtonColors({ theme, variant: "subtle", color: "dark" }, "icon")).toEqual({
      hover: "var(--ly-hover-ghost, var(--mantine-color-dark-light-hover))",
      color: "var(--ly-text-tertiary, var(--mantine-color-dark-light-color))",
    });
  });

  it("keeps the accent on primary-color ghost buttons; icon buttons take the tertiary icon", () => {
    expect(layeredButtonColors({ theme, variant: "subtle" }, "button")).toEqual({
      hover: "var(--ly-hover-ghost, var(--mantine-color-blue-light-hover))",
      color: "var(--ly-accent, var(--mantine-color-blue-light-color))",
    });
    expect(layeredButtonColors({ theme, variant: "subtle" }, "icon")).toEqual({
      hover: "var(--ly-hover-ghost, var(--mantine-color-blue-light-hover))",
      color: "var(--ly-text-tertiary, var(--mantine-color-blue-light-color))",
    });
  });

  it("gives red ghosts the error color and the destructive hover", () => {
    for (const kind of ["button", "icon"] as const) {
      expect(layeredButtonColors({ theme, variant: "subtle", color: "red" }, kind)).toEqual({
        hover: "var(--ly-destructive-hover, var(--mantine-color-red-light-hover))",
        color: "var(--ly-error, var(--mantine-color-red-light-color))",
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
    expect(layeredButtonColors({ theme: custom }, "button")).toEqual({
      background: "var(--ly-accent, bg)",
      hover: "var(--ly-accent-hover, hover)",
    });
    expect(layeredButtonColors({ theme: custom, variant: "subtle", color: "gray" }, "icon")).toEqual({
      hover: "var(--ly-hover-ghost, hover)",
      color: "var(--ly-text-tertiary, fg)",
    });
  });

  it("returns nothing outside the Layered roles", () => {
    expect(layeredButtonColors({ theme, variant: "filled", color: "red" }, "button")).toEqual({});
    expect(layeredButtonColors({ theme, variant: "light" }, "icon")).toEqual({});
    expect(layeredButtonColors({ theme, variant: "subtle", color: "teal" }, "icon")).toEqual({});
  });
});

describe("layeredControlRadius", () => {
  it("uses the control radius only when no radius prop is set", () => {
    expect(layeredControlRadius(undefined)).toBe("var(--ly-radius-control)");
    expect(layeredControlRadius("xl")).toBeUndefined();
    expect(layeredControlRadius(0)).toBeUndefined();
  });
});

describe("layeredButtonSize", () => {
  it("makes xs the 32px / 13px toolbar size", () => {
    expect(layeredButtonSize("xs")).toEqual({
      "--button-height": "var(--ly-control-height-xs)",
      "--button-fz": "var(--ly-label-size)",
    });
  });

  it("leaves sm, already 36px / 14px, and every other size to Mantine", () => {
    for (const size of [undefined, "sm", "md", "lg", "compact-xs", "compact-sm"]) {
      expect(layeredButtonSize(size)).toEqual({});
    }
  });
});
