import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, Select, TextInput } from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { layeredInputWrapper } from "./InputWrapper";
import classes from "./InputWrapper.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function renderWithTheme(node: ReactNode) {
  return render(
    <MantineProvider env="test" theme={createTheme({ components: { InputWrapper: layeredInputWrapper } })}>
      {node}
    </MantineProvider>,
  );
}

// True when the description comes after the field in document order.
function descriptionFollowsField(container: HTMLElement, description: string) {
  const field = container.querySelector(".mantine-Input-wrapper");
  const text = screen.getByText(description);
  return Boolean(field.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("layeredInputWrapper", () => {
  it("puts the description below the field by default", () => {
    expect(layeredInputWrapper.defaultProps).toEqual({ inputWrapperOrder: ["label", "input", "description", "error"] });
  });

  it("styles the label, description and error, except when unstyled", () => {
    expect(layeredInputWrapper.classNames(theme, {}, undefined)).toEqual({
      label: classes.label,
      description: classes.description,
      error: classes.error,
    });
    expect(layeredInputWrapper.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });

  it("reaches TextInput, Select and dates inputs", () => {
    const { container } = renderWithTheme(
      <>
        <TextInput label="Name" description="Text description" />
        <Select label="Role" data={["Member"]} description="Select description" />
        <DatePickerInput label="Starts" description="Date description" />
      </>,
    );
    const fields = container.querySelectorAll(".mantine-Input-wrapper");
    expect(fields).toHaveLength(3);
    for (const [index, description] of ["Text description", "Select description", "Date description"].entries()) {
      const text = screen.getByText(description);
      expect(fields[index].compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("keeps a feature's own order", () => {
    const { container } = renderWithTheme(
      <TextInput
        label="Name"
        description="Above the field"
        inputWrapperOrder={["label", "description", "input", "error"]}
      />,
    );
    expect(descriptionFollowsField(container, "Above the field")).toBe(false);
  });
});
