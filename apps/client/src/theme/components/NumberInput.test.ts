import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import { numberInputTheme } from "./NumberInput";
import classes from "./NumberInput.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

describe("numberInputTheme", () => {
  it("styles the root column width and the step controls, except when unstyled", () => {
    expect(numberInputTheme.classNames(theme, {}, undefined)).toEqual({
      root: classes.root,
      controls: classes.controls,
      control: classes.control,
    });
    expect(numberInputTheme.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });
});
