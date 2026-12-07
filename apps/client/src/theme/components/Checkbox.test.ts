import { Checkbox, createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { CheckboxIndicatorProps, CheckboxProps } from "@mantine/core";
import { isDocmostToggleSize, checkboxTheme, checkboxIndicatorTheme } from "./Checkbox";
import classes from "./Checkbox.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: CheckboxProps) => checkboxTheme.vars(theme, props, undefined).root;
const classNames = (props: CheckboxProps) => checkboxTheme.classNames(theme, props, undefined);
const indicatorVars = (props: CheckboxIndicatorProps) =>
  checkboxIndicatorTheme.vars(theme, props, undefined).indicator;
const indicatorClassNames = (props: CheckboxIndicatorProps) =>
  checkboxIndicatorTheme.classNames(theme, props, undefined);

describe("isDocmostToggleSize", () => {
  it("covers xs, sm and unsized toggles only", () => {
    expect(isDocmostToggleSize(undefined)).toBe(true);
    expect(isDocmostToggleSize("xs")).toBe(true);
    expect(isDocmostToggleSize("sm")).toBe(true);
    expect(isDocmostToggleSize("md")).toBe(false);
    expect(isDocmostToggleSize("xl")).toBe(false);
    expect(isDocmostToggleSize(18)).toBe(false);
  });
});

describe("checkboxTheme", () => {
  it("gives xs, sm and unsized checkboxes the 16px box; md and up keep Mantine's", () => {
    expect(vars({})["--checkbox-size"]).toBe("var(--docmost-checkbox-size)");
    expect(vars({ size: "xs" })["--checkbox-size"]).toBe("var(--docmost-checkbox-size)");
    expect(vars({ size: "sm" })["--checkbox-size"]).toBe("var(--docmost-checkbox-size)");
    expect(vars({ size: "md" })["--checkbox-size"]).toBeUndefined();
    expect(vars({ size: "lg" })["--checkbox-size"]).toBeUndefined();
  });

  it("fills checked boxes with the accent, keeping a color prop and the other variants", () => {
    expect(vars({})["--checkbox-color"]).toBe("var(--docmost-accent, var(--mantine-color-blue-filled))");
    expect(vars({ variant: "filled", size: "md" })["--checkbox-color"]).toBe(
      "var(--docmost-accent, var(--mantine-color-blue-filled))",
    );
    expect(vars({ color: "dark" })["--checkbox-color"]).toBeUndefined();
    expect(vars({ variant: "outline" })["--checkbox-color"]).toBeUndefined();
    expect(vars({ variant: "light" })["--checkbox-color"]).toBeUndefined();
  });

  it("defaults to the Docmost radius, which Mantine passes through and a radius prop replaces", () => {
    expect(checkboxTheme.defaultProps).toEqual({ radius: "var(--docmost-radius-checkbox)" });
    expect(Checkbox.varsResolver(theme, { radius: "var(--docmost-radius-checkbox)" }, undefined).root).toHaveProperty(
      "--checkbox-radius",
      "var(--docmost-radius-checkbox)",
    );
  });

  it("marks the compact sizes for the 10px label gap and adds the state classes", () => {
    expect(classNames({})).toEqual({
      root: `${classes.root} ${classes.compact}`,
      inner: classes.inner,
      input: classes.input,
      icon: classes.icon,
      label: classes.label,
    });
    expect(classNames({ size: "xs" }).root).toBe(`${classes.root} ${classes.compact}`);
    expect(classNames({ size: "md" }).root).toBe(classes.root);
    expect(classNames({ unstyled: true })).toEqual({});
  });
});

describe("checkboxIndicatorTheme", () => {
  it("matches the checkbox: 16px at xs, sm and unsized, accent fill, Docmost radius", () => {
    expect(indicatorVars({ size: "sm" })).toEqual({
      "--checkbox-size": "var(--docmost-checkbox-size)",
      "--checkbox-color": "var(--docmost-accent, var(--mantine-color-blue-filled))",
    });
    expect(indicatorVars({ size: "lg", color: "red" })).toEqual({});
    expect(checkboxIndicatorTheme.defaultProps).toEqual({ radius: "var(--docmost-radius-checkbox)" });
  });

  it("adds the state classes unless unstyled", () => {
    expect(indicatorClassNames({})).toEqual({ indicator: classes.indicator, icon: classes.indicatorIcon });
    expect(indicatorClassNames({ unstyled: true })).toEqual({});
  });
});
