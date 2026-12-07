import { createTheme, DEFAULT_THEME, mergeMantineTheme, rem } from "@mantine/core";
import type { ButtonProps } from "@mantine/core";
import { buttonTheme } from "./Button";
import classes from "./Button.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: ButtonProps) => buttonTheme.vars(theme, props, undefined).root;
const classNames = (props: ButtonProps) => buttonTheme.classNames(theme, props, undefined);

describe("buttonTheme", () => {
  it("sets the xs size and the role colors, leaving the radius to the theme default", () => {
    expect(vars({ variant: "default", size: "xs" })).toEqual({
      "--button-height": "var(--docmost-control-height-xs)",
      "--button-fz": "var(--docmost-label-size)",
      "--button-bg": "var(--docmost-panel, var(--mantine-color-default))",
      "--button-hover": "var(--docmost-hover-secondary, var(--mantine-color-default-hover))",
      "--button-color": "var(--docmost-text, var(--mantine-color-default-color))",
      "--button-bd": `${rem(1)} solid var(--docmost-button-border, var(--mantine-color-default-border))`,
    });
    expect(vars({})).toEqual({
      "--button-bg": "var(--docmost-accent, var(--mantine-color-blue-filled))",
      "--button-hover": "var(--docmost-accent-hover, var(--mantine-color-blue-filled-hover))",
    });
  });

  it("gives filled in other colors the Docmost height but Mantine's colors", () => {
    expect(vars({ variant: "filled", color: "red", size: "xs" })).toEqual({
      "--button-height": "var(--docmost-control-height-xs)",
      "--button-fz": "var(--docmost-label-size)",
    });
  });

  it("never sets the radius, so a radius prop keeps winning; other sizes, light and outline keep Mantine's", () => {
    expect(vars({ variant: "default", radius: "xl", size: "md" })).not.toHaveProperty("--button-radius");
    expect(vars({ variant: "default", size: "xs" })).not.toHaveProperty("--button-radius");
    expect(vars({ variant: "default", size: "md" })).not.toHaveProperty("--button-height");
    expect(vars({ variant: "light", size: "xs" })).toEqual({
      "--button-height": "var(--docmost-control-height-xs)",
      "--button-fz": "var(--docmost-label-size)",
    });
    expect(vars({ variant: "outline", radius: 0, size: "compact-sm" })).toEqual({});
  });

  it("marks the root with the role that has shadows or section colors", () => {
    expect(classNames({}).root).toBe(`${classes.root} ${classes.primary}`);
    expect(classNames({ variant: "default" }).root).toBe(`${classes.root} ${classes.secondary}`);
    expect(classNames({ variant: "subtle", color: "dark" }).root).toBe(`${classes.root} ${classes.ghost}`);
    expect(classNames({ variant: "subtle" }).root).toBe(classes.root);
    expect(classNames({ variant: "filled", color: "red" }).root).toBe(classes.root);
    expect(classNames({ variant: "outline" }).root).toBe(classes.root);
    expect(classNames({}).section).toBe(classes.section);
  });

  it("adds no class to unstyled buttons", () => {
    expect(classNames({ unstyled: true })).toEqual({});
  });
});
