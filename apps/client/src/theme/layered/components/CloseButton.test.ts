import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { CloseButtonProps } from "@mantine/core";
import { layeredCloseButton } from "./CloseButton";
import classes from "./CloseButton.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const classNames = (props: CloseButtonProps) => layeredCloseButton.classNames(theme, props, undefined);

describe("layeredCloseButton", () => {
  it("sets no vars: the radius is the theme default and size props keep winning", () => {
    expect(layeredCloseButton.vars).toBeUndefined();
  });

  it("marks unsized subtle close buttons, Mantine's default variant, for the 32px size", () => {
    expect(classNames({}).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ variant: "subtle" }).root).toBe(`${classes.root} ${classes.defaultSize}`);
    expect(classNames({ size: "sm" }).root).toBe(classes.root);
    expect(classNames({ variant: "transparent" }).root).toBe(classes.root);
    expect(classNames({ unstyled: true })).toEqual({});
  });
});
