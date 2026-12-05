import { createTheme, DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import { isLayeredReadOnly, layeredInput, layeredInputPlaceholder } from "./Input";
import classes from "./Input.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const classNames = (props: Record<string, unknown>) => layeredInput.classNames(theme, props, undefined);

describe("layeredInput", () => {
  it("gives default and filled fields the Layered wrapper and input classes", () => {
    const field = { wrapper: classes.wrapper, input: classes.input };
    expect(classNames({ __staticSelector: "TextInput" })).toEqual(field);
    expect(classNames({ __staticSelector: "Select", variant: "filled", pointer: true })).toEqual(field);
    expect(classNames({ variant: "default" })).toEqual(field);
  });

  it("marks Textarea and JsonInput fields for the textarea padding", () => {
    expect(classNames({ __staticSelector: "Textarea" }).input).toBe(`${classes.input} ${classes.textarea}`);
    expect(classNames({ __staticSelector: "JsonInput" }).input).toBe(`${classes.input} ${classes.textarea}`);
    expect(classNames({ __staticSelector: "TextInput" }).input).toBe(classes.input);
  });

  it("marks read-only fields on the wrapper", () => {
    expect(classNames({ __staticSelector: "TextInput", readOnly: true }).wrapper).toBe(
      `${classes.wrapper} ${classes.readOnly}`,
    );
    expect(classNames({ __staticSelector: "TextInput", readOnly: true, pointer: true }).wrapper).toBe(
      `${classes.wrapper} ${classes.readOnly}`,
    );
  });

  it("adds the inline look to table selects (variant inline)", () => {
    expect(classNames({ __staticSelector: "Select", variant: "inline", pointer: true })).toEqual({
      wrapper: `${classes.wrapper} ${classes.inline}`,
      input: `${classes.input} ${classes.inlineInput}`,
    });
    expect(classNames({ __staticSelector: "Select", variant: "filled" }).wrapper).toBe(classes.wrapper);
  });

  it("leaves unstyled inputs and dropdown search inputs to Mantine", () => {
    expect(classNames({ unstyled: true })).toEqual({});
    expect(classNames({ variant: "unstyled" })).toEqual({});
    expect(classNames({ __staticSelector: "Combobox" })).toEqual({});
    expect(classNames({ __staticSelector: "Menu" })).toEqual({});
  });
});

describe("isLayeredReadOnly", () => {
  it("is true for read-only fields", () => {
    expect(isLayeredReadOnly({ readOnly: true })).toBe(true);
    expect(isLayeredReadOnly({ readOnly: true, __staticSelector: "NumberInput" })).toBe(true);
    // A searchable Select passes the readOnly prop through.
    expect(isLayeredReadOnly({ readOnly: true, __staticSelector: "Select", pointer: false })).toBe(true);
  });

  it("is false for editable fields and for a Select that is read-only only to block typing", () => {
    expect(isLayeredReadOnly({})).toBe(false);
    expect(isLayeredReadOnly({ readOnly: false })).toBe(false);
    expect(isLayeredReadOnly({ readOnly: true, __staticSelector: "Select", pointer: true })).toBe(false);
  });
});

describe("layeredInputPlaceholder", () => {
  it("keeps Input.Placeholder in the placeholder color, except when unstyled", () => {
    expect(layeredInputPlaceholder.classNames(theme, {}, undefined)).toEqual({ placeholder: classes.placeholder });
    expect(layeredInputPlaceholder.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });
});
