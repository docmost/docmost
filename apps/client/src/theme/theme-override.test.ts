import {
  Avatar,
  createTheme,
  DEFAULT_THEME,
  mergeMantineTheme,
  mergeThemeOverrides,
  rem,
  v8CssVariablesResolver,
} from "@mantine/core";
import { describe, expect, it } from "vitest";
import { theme as appTheme } from "@/theme";
import { docmostThemeOverride } from "./theme-override";

// Docmost's own createTheme already asks for the sm default radius.
const theme = mergeMantineTheme(DEFAULT_THEME, mergeThemeOverrides(createTheme({ defaultRadius: "sm" }), docmostThemeOverride));

describe("docmostThemeOverride", () => {
  it("sets the Docmost radius scale, with sm (8px) as the default radius", () => {
    expect(theme.radius).toEqual({ xs: rem(6), sm: rem(8), md: rem(10), lg: rem(12), xl: rem(32) });
    expect(theme.defaultRadius).toBe("sm");
    const { variables } = v8CssVariablesResolver(theme);
    expect(variables["--mantine-radius-default"]).toBe(rem(8));
    expect(variables["--mantine-radius-xs"]).toBe(rem(6));
    expect(variables["--mantine-radius-lg"]).toBe(rem(12));
  });

  it("reaches the app theme through Docmost's merge", () => {
    const merged = mergeMantineTheme(DEFAULT_THEME, appTheme);
    expect(merged.radius).toEqual(theme.radius);
    expect(merged.defaultRadius).toBe("sm");
  });

  it("keeps Mantine's theme shadows, which the shared and dark variables come from", () => {
    expect(theme.shadows).toEqual(DEFAULT_THEME.shadows);
  });

  it("leaves Avatar on Mantine's fully round default, which no theme radius reaches", () => {
    expect(Avatar.varsResolver(theme, {}, undefined).root?.["--avatar-radius"]).toBeUndefined();
  });
});
