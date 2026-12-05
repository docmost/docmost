import {
  Autocomplete,
  Combobox,
  createTheme,
  DEFAULT_THEME,
  HoverCard,
  MantineProvider,
  mergeMantineTheme,
  MultiSelect,
  Popover,
  Select,
  TagsInput,
  useCombobox,
} from "@mantine/core";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import comboboxClasses from "./Combobox.module.css";
import { layeredComponents } from "./index";
import { isComboboxPopover, layeredHoverCard, layeredPopover } from "./Popover";
import classes from "./Popover.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const PARTS = { dropdown: classes.dropdown, arrow: classes.arrow };

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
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

const renderWithTheme = (node: ReactNode, components = layeredComponents) =>
  render(
    <MantineProvider env="test" theme={createTheme({ components })}>
      {node}
    </MantineProvider>,
  );

function CustomCombobox() {
  const store = useCombobox({ defaultOpened: true });
  return (
    <Combobox store={store}>
      <Combobox.Target>
        <button type="button">Pick a view</button>
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options>
          <Combobox.Option value="table">Table</Combobox.Option>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

describe("isComboboxPopover", () => {
  it("recognises the Popover a Combobox renders: no roles, kept mounted with display none", () => {
    expect(isComboboxPopover({ withRoles: false, keepMountedMode: "display-none" })).toBe(true);
  });

  it("leaves feature popovers, including those without roles", () => {
    expect(isComboboxPopover({})).toBe(false);
    expect(isComboboxPopover({ withRoles: true })).toBe(false);
    expect(isComboboxPopover({ withRoles: false })).toBe(false);
  });
});

describe("layeredPopover", () => {
  it("styles the dropdown and arrow, except when unstyled or inside a Combobox, and sets no default props", () => {
    expect(layeredPopover.classNames(theme, {}, undefined)).toEqual(PARTS);
    expect(layeredPopover.classNames(theme, { withRoles: false }, undefined)).toEqual(PARTS);
    expect(layeredPopover.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    expect(
      layeredPopover.classNames(theme, { withRoles: false, keepMountedMode: "display-none" }, undefined),
    ).toEqual({});
    expect(layeredPopover.defaultProps).toBeUndefined();
  });

  it("leaves a dropdown the feature styles itself, with its arrow, to the feature", () => {
    expect(layeredPopover.classNames(theme, { classNames: { dropdown: "feature-dropdown" } }, undefined)).toEqual({});
  });

  it("gives hover cards the same look, without default props", () => {
    expect(layeredHoverCard.classNames(theme, {}, undefined)).toEqual(PARTS);
    expect(layeredHoverCard.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    expect(layeredHoverCard.defaultProps).toBeUndefined();
  });

  it("is registered for Popover and HoverCard", () => {
    expect(layeredComponents.Popover).toBe(layeredPopover);
    expect(layeredComponents.HoverCard).toBe(layeredHoverCard);
  });
});

describe("in rendered popovers", () => {
  it("reaches a Popover dropdown and its arrow", () => {
    renderWithTheme(
      <Popover opened withArrow>
        <Popover.Target>
          <button type="button">Share</button>
        </Popover.Target>
        <Popover.Dropdown>Share to web</Popover.Dropdown>
      </Popover>,
    );
    const dropdown = screen.getByRole("dialog");
    expect(dropdown.classList).toContain(classes.dropdown);
    expect(dropdown.querySelector(".mantine-Popover-arrow").classList).toContain(classes.arrow);
  });

  it("reaches a feature Popover without roles", () => {
    renderWithTheme(
      <Popover opened withRoles={false}>
        <Popover.Target>
          <button type="button">Add</button>
        </Popover.Target>
        <Popover.Dropdown>Insert a block</Popover.Dropdown>
      </Popover>,
    );
    expect(screen.getByText("Insert a block").classList).toContain(classes.dropdown);
  });

  it("never reaches select dropdowns, which keep their step 5 look", () => {
    const { container } = renderWithTheme(
      <>
        <Select aria-label="Role" data={["Admin"]} dropdownOpened />
        <MultiSelect aria-label="Groups" data={["Design"]} dropdownOpened />
        <Autocomplete aria-label="Space" data={["Engineering"]} dropdownOpened />
        <TagsInput aria-label="Labels" data={["Draft"]} dropdownOpened />
        <CustomCombobox />
      </>,
    );
    for (const name of ["Select", "MultiSelect", "Autocomplete", "TagsInput", "Combobox"]) {
      const dropdown = container.querySelector(`.mantine-${name}-dropdown`);
      expect(dropdown, name).not.toBeNull();
      expect(dropdown.classList, name).toContain(comboboxClasses.dropdown);
      expect(dropdown.classList, name).not.toContain(classes.dropdown);
    }
  });

  it("reaches a HoverCard only through its own extend, because HoverCard renders Popover under its own name", () => {
    const card = (
      <HoverCard initiallyOpened withArrow>
        <HoverCard.Target>
          <button type="button">Ada Lovelace</button>
        </HoverCard.Target>
        <HoverCard.Dropdown>Profile</HoverCard.Dropdown>
      </HoverCard>
    );
    renderWithTheme(card);
    const dropdown = screen.getByText("Profile");
    expect(dropdown.classList).toContain(classes.dropdown);
    expect(dropdown.querySelector(".mantine-HoverCard-arrow").classList).toContain(classes.arrow);
    cleanup();

    renderWithTheme(card, { Popover: layeredPopover });
    expect(screen.getByText("Profile").classList).not.toContain(classes.dropdown);
  });
});
