import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { ActionIconProps } from "@mantine/core";
import { layeredActionIcon } from "./ActionIcon";
import classes from "./ActionIcon.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: ActionIconProps) => layeredActionIcon.vars(theme, props, undefined).root;
const classNames = (props: ActionIconProps) => layeredActionIcon.classNames(theme, props, undefined);

describe("layeredActionIcon", () => {
  it("sets the control radius and the icon colors of each role", () => {
    expect(vars({ variant: "subtle", color: "gray" })).toEqual({
      "--ai-radius": "var(--ly-radius-control)",
      "--ai-hover": "var(--ly-hover-ghost, var(--mantine-color-gray-light-hover))",
      "--ai-color": "var(--ly-text-tertiary, var(--mantine-color-gray-light-color))",
    });
    expect(vars({ variant: "default" })["--ai-color"]).toBe(
      "var(--ly-text-tertiary, var(--mantine-color-default-color))",
    );
    expect(vars({ variant: "subtle" })["--ai-color"]).toBe(
      "var(--ly-text-tertiary, var(--mantine-color-blue-light-color))",
    );
  });

  it("never sets --ai-size inline, so size props and feature rules keep winning", () => {
    expect(vars({ variant: "subtle", color: "gray" })).not.toHaveProperty("--ai-size");
    expect(vars({ variant: "default", size: "lg" })).not.toHaveProperty("--ai-size");
  });

  it("keeps a radius prop and Mantine's colors outside the Layered roles", () => {
    expect(vars({ variant: "transparent", color: "gray", radius: "xl" })).toEqual({});
    expect(vars({ variant: "light", color: "red", radius: "sm" })).toEqual({});
  });

  it("marks roles with shadows and every unsized icon button for the 32px size", () => {
    expect(classNames({ variant: "filled" }).root).toBe(`${classes.root} ${classes.defaultSize} ${classes.primary}`);
    expect(classNames({ variant: "subtle", color: "teal" }).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ variant: "transparent", color: "gray" }).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ variant: "default", size: "lg" }).root).toBe(`${classes.root} ${classes.secondary}`);
    expect(classNames({ variant: "subtle", size: 18 }).root).toBe(classes.root);
    expect(classNames({ unstyled: true })).toEqual({});
  });
});
