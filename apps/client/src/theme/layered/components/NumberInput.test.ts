import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import { layeredNumberInput } from "./NumberInput";
import classes from "./NumberInput.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

describe("layeredNumberInput", () => {
  it("styles the root column width and the step controls, except when unstyled", () => {
    expect(layeredNumberInput.classNames(theme, {}, undefined)).toEqual({
      root: classes.root,
      controls: classes.controls,
      control: classes.control,
    });
    expect(layeredNumberInput.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });
});
