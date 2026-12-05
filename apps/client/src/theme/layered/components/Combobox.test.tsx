import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, MultiSelect, Select } from "@mantine/core";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  isLayeredCompactSize,
  LAYERED_DROPDOWN_SHADOW,
  layeredAutocomplete,
  layeredCombobox,
  layeredComboboxChevron,
  layeredComboboxClassNames,
  layeredMultiSelect,
  layeredSelect,
  layeredTagsInput,
} from "./Combobox";
import classes from "./Combobox.module.css";
import inputClasses from "./Input.module.css";
import { layeredComponents } from "./index";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

const compact = {
  option: `${classes.option} ${classes.compactOption}`,
  groupLabel: `${classes.groupLabel} ${classes.compactGroupLabel}`,
  empty: `${classes.empty} ${classes.compactEmpty}`,
};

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
    <MantineProvider env="test" theme={createTheme({ components: layeredComponents })}>
      {node}
    </MantineProvider>,
  );
}

const dropdownOf = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`.mantine-${name}-dropdown`);

describe("isLayeredCompactSize", () => {
  it("is true for xs, sm and unsized comboboxes", () => {
    expect(isLayeredCompactSize(undefined)).toBe(true);
    expect(isLayeredCompactSize("xs")).toBe(true);
    expect(isLayeredCompactSize("sm")).toBe(true);
  });

  it("is false for md and up and for numeric sizes", () => {
    expect(isLayeredCompactSize("md")).toBe(false);
    expect(isLayeredCompactSize("xl")).toBe(false);
    expect(isLayeredCompactSize(40)).toBe(false);
  });
});

describe("layeredComboboxClassNames", () => {
  it("gives xs, sm and unsized dropdowns the 32px option geometry", () => {
    expect(layeredComboboxClassNames({ size: "sm" })).toEqual({ dropdown: classes.dropdown, ...compact });
    expect(layeredComboboxClassNames({ size: "xs" })).toEqual({ dropdown: classes.dropdown, ...compact });
  });

  it("keeps Mantine's option geometry at md and up", () => {
    expect(layeredComboboxClassNames({ size: "md" })).toEqual({
      dropdown: classes.dropdown,
      option: classes.option,
      groupLabel: classes.groupLabel,
      empty: classes.empty,
    });
  });

  it("drops the border with the Layered shadow and the theme's xs to lg, which carry their own ring", () => {
    for (const shadow of [LAYERED_DROPDOWN_SHADOW, "xs", "sm", "md", "lg"]) {
      expect(layeredComboboxClassNames({ size: "sm", shadow }).dropdown).toBe(
        `${classes.dropdown} ${classes.ringShadow}`,
      );
    }
    expect(layeredComboboxClassNames({ size: "sm", shadow: "xl" }).dropdown).toBe(classes.dropdown);
    expect(layeredComboboxClassNames({ size: "sm", shadow: "0 1px 2px black" }).dropdown).toBe(classes.dropdown);
  });

  it("leaves unstyled comboboxes to Mantine", () => {
    expect(layeredComboboxClassNames({ size: "sm", unstyled: true })).toEqual({});
  });
});

describe("layeredCombobox", () => {
  it("sets the dropdown radius, shadow and offset as defaults a feature can override", () => {
    expect(layeredCombobox.defaultProps).toEqual({
      shadow: "var(--ly-shadow-popover, none)",
      radius: "var(--ly-radius-panel)",
      offset: 6,
    });
    expect(LAYERED_DROPDOWN_SHADOW).toBe("var(--ly-shadow-popover, none)");
  });

  it("adds the search part for custom comboboxes", () => {
    expect(layeredCombobox.classNames(theme, { size: "sm" }, undefined)).toEqual({
      dropdown: classes.dropdown,
      ...compact,
      search: classes.search,
    });
    expect(layeredCombobox.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });
});

describe("select-like components", () => {
  it("put the check on the right in Select and MultiSelect", () => {
    expect(layeredSelect.defaultProps).toEqual({ checkIconPosition: "right" });
    expect(layeredMultiSelect.defaultProps).toEqual({ checkIconPosition: "right" });
    expect(layeredAutocomplete.defaultProps).toBeUndefined();
    expect(layeredTagsInput.defaultProps).toBeUndefined();
  });

  it("share the dropdown classes", () => {
    for (const extension of [layeredSelect, layeredAutocomplete]) {
      expect(extension.classNames(theme, { size: "xs" }, undefined)).toEqual({ dropdown: classes.dropdown, ...compact });
    }
  });

  it("style the values of MultiSelect and TagsInput", () => {
    for (const extension of [layeredMultiSelect, layeredTagsInput]) {
      expect(extension.classNames(theme, { size: "sm" }, undefined)).toEqual({
        dropdown: classes.dropdown,
        ...compact,
        pill: classes.pill,
      });
      expect(extension.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    }
  });

  it("style the chevron, except when unstyled", () => {
    expect(layeredComboboxChevron.classNames(theme, {}, undefined)).toEqual({ chevron: classes.chevron });
    expect(layeredComboboxChevron.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });
});

describe("in a rendered Select", () => {
  it("keeps the theme dropdown defaults when a feature passes other comboboxProps", () => {
    const { container } = renderWithTheme(
      <Select aria-label="Role" data={["Admin", "Member"]} dropdownOpened comboboxProps={{ width: 200 }} />,
    );
    const dropdown = dropdownOf(container, "Select");
    expect(dropdown.style.getPropertyValue("--popover-radius")).toBe("var(--ly-radius-panel)");
    expect(dropdown.style.getPropertyValue("--popover-shadow")).toBe(LAYERED_DROPDOWN_SHADOW);
    expect(dropdown.classList).toContain(classes.ringShadow);
  });

  it("lets a feature's own shadow and radius win, dropping the border only for a ringed theme shadow", () => {
    const { container } = renderWithTheme(
      <>
        <Select aria-label="Role" data={["Admin"]} dropdownOpened comboboxProps={{ shadow: "md", radius: "md" }} />
        <Select aria-label="Format" data={["HTML"]} dropdownOpened comboboxProps={{ shadow: "xl" }} />
      </>,
    );
    const [md, xl] = Array.from(container.querySelectorAll<HTMLElement>(".mantine-Select-dropdown"));
    expect(md.style.getPropertyValue("--popover-radius")).toBe("var(--mantine-radius-md)");
    expect(md.style.getPropertyValue("--popover-shadow")).toBe("var(--mantine-shadow-md)");
    expect(md.classList).toContain(classes.ringShadow);
    expect(xl.style.getPropertyValue("--popover-shadow")).toBe("var(--mantine-shadow-xl)");
    expect(xl.classList).not.toContain(classes.ringShadow);
  });

  it("puts the check on the right unless the feature asks for the left", () => {
    renderWithTheme(
      <>
        <Select aria-label="Role" data={["Admin"]} defaultValue="Admin" dropdownOpened />
        <MultiSelect aria-label="Groups" data={["Design"]} defaultValue={["Design"]} dropdownOpened />
        <Select aria-label="Format" data={["HTML"]} defaultValue="HTML" checkIconPosition="left" dropdownOpened />
      </>,
    );
    const [select, multiSelect, left] = screen.getAllByRole("option", { hidden: true });
    expect(select.hasAttribute("data-reverse")).toBe(true);
    expect(multiSelect.hasAttribute("data-reverse")).toBe(true);
    expect(left.hasAttribute("data-reverse")).toBe(false);
  });

  it("passes variant inline through to the field", () => {
    const { container } = renderWithTheme(<Select aria-label="Role" variant="inline" data={["Admin"]} />);
    const wrapper = container.querySelector(".mantine-Select-wrapper");
    expect(wrapper.getAttribute("data-variant")).toBe("inline");
    expect(wrapper.classList).toContain(inputClasses.inline);
  });
});
