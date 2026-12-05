import { createTheme, DEFAULT_THEME, MantineProvider, Menu, mergeMantineTheme } from "@mantine/core";
import { IconCopy, IconTrash } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layeredComponents } from "./index";
import { layeredMenu } from "./Menu";
import classes from "./Menu.module.css";
import { layeredPopover } from "./Popover";
import popoverClasses from "./Popover.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

const ALL_PARTS = {
  dropdown: classes.dropdown,
  arrow: classes.arrow,
  item: classes.item,
  itemSection: classes.itemSection,
  chevron: classes.chevron,
  label: classes.label,
  divider: classes.divider,
};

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

const target = (
  <Menu.Target>
    <button type="button">Page actions</button>
  </Menu.Target>
);

describe("layeredMenu", () => {
  it("styles the dropdown, items, labels and dividers, except when unstyled, and sets no default props", () => {
    expect(layeredMenu.classNames(theme, {}, undefined)).toEqual(ALL_PARTS);
    expect(layeredMenu.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    expect(layeredMenu.defaultProps).toBeUndefined();
  });

  it("leaves a part the feature styles itself, and the parts drawn with it, to the feature", () => {
    const own = { dropdown: "feature-dropdown", item: "feature-item" };
    const rest = { label: classes.label, divider: classes.divider };
    expect(layeredMenu.classNames(theme, { classNames: own }, undefined)).toEqual(rest);
    expect(layeredMenu.classNames(theme, { classNames: () => own }, undefined)).toEqual(rest);
    expect(layeredMenu.classNames(theme, { classNames: { itemSection: "feature-section" } }, undefined)).toEqual({
      dropdown: classes.dropdown,
      arrow: classes.arrow,
      ...rest,
    });
  });

  it("is registered without redefining Docmost's MenuSub or Badge extends", () => {
    expect(layeredComponents.Menu).toBe(layeredMenu);
    expect(layeredComponents).not.toHaveProperty("MenuSub");
    expect(layeredComponents).not.toHaveProperty("Badge");
  });
});

describe("in a rendered menu", () => {
  it("reaches the dropdown, arrow, items, icon sections, labels and dividers", () => {
    renderWithTheme(
      <Menu opened withArrow>
        {target}
        <Menu.Dropdown>
          <Menu.Label>Page</Menu.Label>
          <Menu.Item leftSection={<IconCopy size={14} />}>Duplicate</Menu.Item>
          <Menu.Divider />
          <Menu.Item color="red">Move to trash</Menu.Item>
        </Menu.Dropdown>
      </Menu>,
    );
    const dropdown = screen.getByRole("menu");
    expect(dropdown.classList).toContain(classes.dropdown);
    expect(dropdown.querySelector(".mantine-Menu-arrow").classList).toContain(classes.arrow);
    const item = screen.getByRole("menuitem", { name: "Duplicate" });
    expect(item.classList).toContain(classes.item);
    expect(item.querySelector(".tabler-icon").closest(`.${classes.itemSection}`)).not.toBeNull();
    expect(screen.getByText("Page").classList).toContain(classes.label);
    expect(dropdown.querySelector(".mantine-Menu-divider").classList).toContain(classes.divider);
  });

  it("never takes the Popover module, because Menu renders Popover under its own name", () => {
    renderWithTheme(
      <Menu opened>
        {target}
        <Menu.Dropdown>
          <Menu.Item>Duplicate</Menu.Item>
        </Menu.Dropdown>
      </Menu>,
      { Popover: layeredPopover },
    );
    const dropdown = screen.getByRole("menu");
    expect(dropdown.classList).not.toContain(popoverClasses.dropdown);
    expect(dropdown.classList).not.toContain(classes.dropdown);
  });

  it("marks colored items with an inline color, which keeps their icons in the item color", () => {
    renderWithTheme(
      <Menu opened>
        {target}
        <Menu.Dropdown>
          <Menu.Item leftSection={<IconCopy size={16} />}>Duplicate</Menu.Item>
          <Menu.Item color="red" leftSection={<IconTrash size={16} />}>
            Delete
          </Menu.Item>
          <Menu.Item c="red" leftSection={<IconTrash size={16} />}>
            Revoke
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>,
    );
    expect(screen.getByRole("menuitem", { name: "Duplicate" }).getAttribute("style") ?? "").not.toContain("color");
    expect(screen.getByRole("menuitem", { name: "Delete" }).getAttribute("style")).toContain(
      "--menu-item-color: var(--mantine-color-red-6)",
    );
    expect(screen.getByRole("menuitem", { name: "Revoke" }).getAttribute("style")).toContain(
      "color: var(--mantine-color-red-text)",
    );
  });

  it("gives submenu dropdowns the menu look, with the matching Popover look under the Popover name", () => {
    renderWithTheme(
      <Menu opened>
        {target}
        <Menu.Dropdown>
          <Menu.Sub opened>
            <Menu.Sub.Target>
              <Menu.Sub.Item>Move to</Menu.Sub.Item>
            </Menu.Sub.Target>
            <Menu.Sub.Dropdown>
              <Menu.Item>Engineering</Menu.Item>
            </Menu.Sub.Dropdown>
          </Menu.Sub>
        </Menu.Dropdown>
      </Menu>,
    );
    const submenu = screen.getByRole("menuitem", { name: "Engineering" }).closest("[data-menu-dropdown]");
    expect(submenu.classList).toContain(classes.dropdown);
    expect(submenu.classList).toContain(popoverClasses.dropdown);
    const trigger = screen.getByRole("menuitem", { name: "Move to" });
    expect(trigger.classList).toContain(classes.item);
    expect(trigger.querySelector(`.${classes.chevron}`)).not.toBeNull();
  });
});
