import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import type { SwitchProps } from "@mantine/core";
import { switchTheme } from "./Switch";
import classes from "./Switch.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const vars = (props: SwitchProps) => switchTheme.vars(theme, props, undefined).root;
const classNames = (props: SwitchProps) => switchTheme.classNames(theme, props, undefined);

const DOCMOST_TRACK = {
  "--switch-width": "var(--docmost-switch-width)",
  "--switch-height": "var(--docmost-switch-height)",
  "--switch-thumb-size": "var(--docmost-switch-thumb-size)",
  "--switch-track-label-padding": "var(--docmost-switch-thumb-inset)",
};
const ACCENT = "var(--docmost-accent, var(--mantine-primary-color-filled))";

describe("switchTheme", () => {
  it("gives xs, sm and unsized switches the 34x20 track and the 16px thumb", () => {
    for (const size of [undefined, "xs", "sm"]) {
      expect(vars({ size })).toEqual({ ...DOCMOST_TRACK, "--switch-color": ACCENT });
    }
  });

  it("keeps Mantine's dimensions at md and up, with the accent", () => {
    expect(vars({ size: "md" })).toEqual({ "--switch-color": ACCENT });
    expect(vars({ size: "xl" })).toEqual({ "--switch-color": ACCENT });
  });

  it("keeps a color prop", () => {
    expect(vars({ color: "blue" })).toEqual(DOCMOST_TRACK);
  });

  it("drops the dot inside the thumb by default", () => {
    expect(switchTheme.defaultProps).toEqual({ withThumbIndicator: false });
  });

  it("marks the compact sizes for the label line and adds the state classes", () => {
    expect(classNames({})).toEqual({
      root: classes.compact,
      input: classes.input,
      track: classes.track,
      thumb: classes.thumb,
      label: classes.label,
    });
    expect(classNames({ size: "xs" }).root).toBe(classes.compact);
    expect(classNames({ size: "md" }).root).toBe("");
    expect(classNames({ unstyled: true })).toEqual({});
  });
});
