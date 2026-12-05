import { createTheme, DEFAULT_THEME, mergeMantineTheme, rem } from "@mantine/core";
import type { ButtonProps } from "@mantine/core";
import { layeredButton } from "./Button";
import classes from "./Button.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: ButtonProps) => layeredButton.vars(theme, props, undefined).root;
const classNames = (props: ButtonProps) => layeredButton.classNames(theme, props, undefined);

describe("layeredButton", () => {
  it("sets the control radius, the xs size and the role colors", () => {
    expect(vars({ variant: "default", size: "xs" })).toEqual({
      "--button-radius": "var(--ly-radius-control)",
      "--button-height": "var(--ly-control-height-xs)",
      "--button-fz": "var(--ly-label-size)",
      "--button-bg": "var(--ly-panel, var(--mantine-color-default))",
      "--button-hover": "var(--ly-hover-secondary, var(--mantine-color-default-hover))",
      "--button-color": "var(--ly-text, var(--mantine-color-default-color))",
      "--button-bd": `${rem(1)} solid var(--ly-button-border, var(--mantine-color-default-border))`,
    });
    expect(vars({})).toEqual({
      "--button-radius": "var(--ly-radius-control)",
      "--button-bg": "var(--ly-accent, var(--mantine-color-blue-filled))",
      "--button-hover": "var(--ly-accent-hover, var(--mantine-color-blue-filled-hover))",
    });
  });

  it("gives filled in other colors the Layered height but Mantine's colors", () => {
    expect(vars({ variant: "filled", color: "red", size: "xs" })).toEqual({
      "--button-radius": "var(--ly-radius-control)",
      "--button-height": "var(--ly-control-height-xs)",
      "--button-fz": "var(--ly-label-size)",
    });
  });

  it("keeps a radius prop and other sizes; light and outline keep Mantine's colors", () => {
    expect(vars({ variant: "default", radius: "xl", size: "md" })["--button-radius"]).toBeUndefined();
    expect(vars({ variant: "default", size: "md" })).not.toHaveProperty("--button-height");
    expect(vars({ variant: "light", size: "xs" })).toEqual({
      "--button-radius": "var(--ly-radius-control)",
      "--button-height": "var(--ly-control-height-xs)",
      "--button-fz": "var(--ly-label-size)",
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
