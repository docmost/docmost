import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, Tabs } from "@mantine/core";
import type { TabsProps } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layeredComponents } from "./index";
import { layeredTabs } from "./Tabs";
import classes from "./Tabs.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderTabs = (props: Partial<TabsProps> = {}) =>
  render(
    <MantineProvider env="test" theme={createTheme({ components: layeredComponents })}>
      <Tabs defaultValue="direct" {...props}>
        <Tabs.List>
          <Tabs.Tab value="direct">Direct</Tabs.Tab>
          <Tabs.Tab value="updates">Updates</Tabs.Tab>
        </Tabs.List>
      </Tabs>
    </MantineProvider>,
  );

describe("layeredTabs", () => {
  it("styles the list and tabs of default tabs only", () => {
    const all = { list: classes.list, tab: classes.tab };
    expect(layeredTabs.classNames(theme, {}, undefined)).toEqual(all);
    expect(layeredTabs.classNames(theme, { variant: "default" }, undefined)).toEqual(all);
    expect(layeredTabs.classNames(theme, { variant: "pills" }, undefined)).toEqual({});
    expect(layeredTabs.classNames(theme, { variant: "outline" }, undefined)).toEqual({});
    expect(layeredTabs.classNames(theme, { unstyled: true }, undefined)).toEqual({});
  });

  it("leaves a part the feature styles itself to the feature", () => {
    expect(layeredTabs.classNames(theme, { classNames: { tab: "feature-tab" } }, undefined)).toEqual({
      list: classes.list,
    });
  });

  it("is registered", () => {
    expect(layeredComponents.Tabs).toBe(layeredTabs);
  });
});

describe("in rendered tabs", () => {
  it("reaches the list and every tab", () => {
    renderTabs();
    expect(screen.getByRole("tablist").classList).toContain(classes.list);
    for (const tab of screen.getAllByRole("tab")) expect(tab.classList).toContain(classes.tab);
  });

  it("skips pills", () => {
    renderTabs({ variant: "pills" });
    expect(screen.getByRole("tablist").classList).not.toContain(classes.list);
    expect(screen.getByRole("tab", { name: "Direct" }).classList).not.toContain(classes.tab);
  });
});
