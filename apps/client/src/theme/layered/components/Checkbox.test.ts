import { Checkbox, createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { CheckboxIndicatorProps, CheckboxProps } from "@mantine/core";
import { isLayeredToggleSize, layeredCheckbox, layeredCheckboxIndicator } from "./Checkbox";
import classes from "./Checkbox.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: CheckboxProps) => layeredCheckbox.vars(theme, props, undefined).root;
const classNames = (props: CheckboxProps) => layeredCheckbox.classNames(theme, props, undefined);
const indicatorVars = (props: CheckboxIndicatorProps) =>
  layeredCheckboxIndicator.vars(theme, props, undefined).indicator;
const indicatorClassNames = (props: CheckboxIndicatorProps) =>
  layeredCheckboxIndicator.classNames(theme, props, undefined);

describe("isLayeredToggleSize", () => {
  it("covers xs, sm and unsized toggles only", () => {
    expect(isLayeredToggleSize(undefined)).toBe(true);
    expect(isLayeredToggleSize("xs")).toBe(true);
    expect(isLayeredToggleSize("sm")).toBe(true);
    expect(isLayeredToggleSize("md")).toBe(false);
    expect(isLayeredToggleSize("xl")).toBe(false);
    expect(isLayeredToggleSize(18)).toBe(false);
  });
});

describe("layeredCheckbox", () => {
  it("gives xs, sm and unsized checkboxes the 16px box; md and up keep Mantine's", () => {
    expect(vars({})["--checkbox-size"]).toBe("var(--ly-checkbox-size)");
    expect(vars({ size: "xs" })["--checkbox-size"]).toBe("var(--ly-checkbox-size)");
    expect(vars({ size: "sm" })["--checkbox-size"]).toBe("var(--ly-checkbox-size)");
    expect(vars({ size: "md" })["--checkbox-size"]).toBeUndefined();
    expect(vars({ size: "lg" })["--checkbox-size"]).toBeUndefined();
  });

  it("fills checked boxes with the accent, keeping a color prop and the other variants", () => {
    expect(vars({})["--checkbox-color"]).toBe("var(--ly-accent, var(--mantine-color-blue-filled))");
    expect(vars({ variant: "filled", size: "md" })["--checkbox-color"]).toBe(
      "var(--ly-accent, var(--mantine-color-blue-filled))",
    );
    expect(vars({ color: "dark" })["--checkbox-color"]).toBeUndefined();
    expect(vars({ variant: "outline" })["--checkbox-color"]).toBeUndefined();
    expect(vars({ variant: "light" })["--checkbox-color"]).toBeUndefined();
  });

  it("defaults to the Layered radius, which Mantine passes through and a radius prop replaces", () => {
    expect(layeredCheckbox.defaultProps).toEqual({ radius: "var(--ly-radius-checkbox)" });
    expect(Checkbox.varsResolver(theme, { radius: "var(--ly-radius-checkbox)" }, undefined).root).toHaveProperty(
      "--checkbox-radius",
      "var(--ly-radius-checkbox)",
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

describe("layeredCheckboxIndicator", () => {
  it("matches the checkbox: 16px at xs, sm and unsized, accent fill, Layered radius", () => {
    expect(indicatorVars({ size: "sm" })).toEqual({
      "--checkbox-size": "var(--ly-checkbox-size)",
      "--checkbox-color": "var(--ly-accent, var(--mantine-color-blue-filled))",
    });
    expect(indicatorVars({ size: "lg", color: "red" })).toEqual({});
    expect(layeredCheckboxIndicator.defaultProps).toEqual({ radius: "var(--ly-radius-checkbox)" });
  });

  it("adds the state classes unless unstyled", () => {
    expect(indicatorClassNames({})).toEqual({ indicator: classes.indicator, icon: classes.indicatorIcon });
    expect(indicatorClassNames({ unstyled: true })).toEqual({});
  });
});
