import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { CloseButtonProps } from "@mantine/core";
import { layeredCloseButton } from "./CloseButton";
import classes from "./CloseButton.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: CloseButtonProps) => layeredCloseButton.vars(theme, props, undefined).root;
const classNames = (props: CloseButtonProps) => layeredCloseButton.classNames(theme, props, undefined);

describe("layeredCloseButton", () => {
  it("sets the control radius unless a radius prop is set", () => {
    expect(vars({})).toEqual({ "--cb-radius": "var(--ly-radius-control)" });
    expect(vars({ radius: "xl" })).toEqual({});
  });

  it("never sets the size or icon size inline", () => {
    expect(vars({ size: "sm" })).not.toHaveProperty("--cb-size");
    expect(vars({})).not.toHaveProperty("--cb-icon-size");
  });

  it("marks unsized subtle close buttons, Mantine's default variant, for the 32px size", () => {
    expect(classNames({}).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ variant: "subtle" }).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ size: "sm" }).root).toBe(classes.root);
    expect(classNames({ variant: "transparent" }).root).toBe(classes.root);
    expect(classNames({ unstyled: true })).toEqual({});
  });
});
