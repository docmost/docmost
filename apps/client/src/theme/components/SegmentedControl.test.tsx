import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, SegmentedControl } from "@mantine/core";
import type { SegmentedControlProps } from "@mantine/core";
import cx from "clsx";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DOCMOST_SEGMENT_SHADOW, segmentedControlTheme } from "./SegmentedControl";
import classes from "./SegmentedControl.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const DATA = ["Month", "Week", "Day"];
type Props = Partial<SegmentedControlProps>;

const classNames = (props: Props) => segmentedControlTheme.classNames(theme, { data: DATA, ...props }, undefined);
const vars = (props: Props) => segmentedControlTheme.vars(theme, { data: DATA, ...props }, undefined).root;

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

describe("segmentedControlTheme", () => {
  it("sets 28px items with 13px text at xs, sm and unsized", () => {
    for (const size of [undefined, "xs", "sm"]) {
      expect(vars({ size })).toEqual({
        "--sc-radius": "var(--docmost-radius-track)",
        "--sc-shadow": DOCMOST_SEGMENT_SHADOW,
        "--sc-padding": "0 var(--docmost-segmented-item-padding-x)",
        "--sc-font-size": "var(--docmost-label-size)",
      });
    }
    expect(DOCMOST_SEGMENT_SHADOW).toBe("var(--docmost-shadow-selected, var(--mantine-shadow-xs))");
  });

  it("keeps Mantine's padding and font size from md up, a radius prop and a color prop's flat indicator", () => {
    expect(vars({ size: "md" })).toEqual({
      "--sc-radius": "var(--docmost-radius-track)",
      "--sc-shadow": DOCMOST_SEGMENT_SHADOW,
      "--sc-padding": undefined,
      "--sc-font-size": undefined,
    });
    expect(vars({ size: "xs", radius: "md", color: "blue" })).toMatchObject({
      "--sc-radius": undefined,
      "--sc-shadow": undefined,
    });
  });

  it("styles the track, indicator and labels, compact only at xs, sm and unsized, item radius only without a radius prop", () => {
    expect(classNames({ size: "xs" })).toEqual({
      root: cx(classes.root, classes.compact),
      indicator: cx(classes.indicator, classes.itemRadius),
      label: cx(classes.label, classes.itemRadius),
    });
    expect(classNames({ size: "lg", radius: "md" })).toEqual({
      root: classes.root,
      indicator: classes.indicator,
      label: classes.label,
    });
    expect(classNames({ unstyled: true })).toEqual({});
  });

  it("reaches a rendered control and lets a size prop's Mantine vars stand from md up", () => {
    render(
      <MantineProvider env="test" theme={createTheme({ components: { SegmentedControl: segmentedControlTheme } })}>
        <SegmentedControl data={DATA} defaultValue="Week" aria-label="Layout" />
        <SegmentedControl data={DATA} defaultValue="Week" aria-label="Large layout" size="lg" />
      </MantineProvider>,
    );
    const compact = screen.getByRole("radiogroup", { name: "Layout" });
    expect(compact.classList.contains(classes.compact)).toBe(true);
    expect(compact.style.getPropertyValue("--sc-padding")).toBe("0 var(--docmost-segmented-item-padding-x)");
    expect(compact.style.getPropertyValue("--sc-radius")).toBe("var(--docmost-radius-track)");
    expect(screen.getAllByText("Week")[0].closest("label")?.classList.contains(classes.itemRadius)).toBe(true);

    const large = screen.getByRole("radiogroup", { name: "Large layout" });
    expect(large.classList.contains(classes.compact)).toBe(false);
    expect(large.style.getPropertyValue("--sc-padding")).toBe("var(--sc-padding-lg)");
    expect(large.style.getPropertyValue("--sc-font-size")).toBe("var(--mantine-font-size-lg)");
  });
});
