import type { ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DocmostStatusColor } from "@/theme/tokens";
import { StatusPill } from "./status-pill";
import { statusPillColors, toStatusPillColor } from "./status-pill.utils";
import classes from "./status-pill.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderPill = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

const rootOf = (label: string) => screen.getByText(label).closest(`.${classes.root}`) as HTMLElement;

// Each status color and the Mantine color of the light Badge it replaces, which dark mode keeps.
const MANTINE_FALLBACKS: Record<DocmostStatusColor, string> = {
  neutral: "gray",
  blue: "blue",
  violet: "violet",
  orange: "orange",
  green: "green",
  yellow: "yellow",
  red: "red",
};

describe("StatusPill", () => {
  it("renders the label after a 6px dot that screen readers skip", () => {
    renderPill(<StatusPill color="green">Healthy</StatusPill>);
    const root = rootOf("Healthy");
    const dot = root.querySelector(`.${classes.dot}`);
    expect(dot).not.toBeNull();
    expect(dot.getAttribute("aria-hidden")).toBe("true");
    expect(dot.textContent).toBe("");
    expect(dot.compareDocumentPosition(screen.getByText("Healthy")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root.textContent).toBe("Healthy");
  });

  it("requires a text label", () => {
    // @ts-expect-error a status never shows by color alone
    const missing = <StatusPill color="blue" />;
    // @ts-expect-error the label is text
    const element = <StatusPill color="blue">{<span>Active</span>}</StatusPill>;
    expect(missing.props.children).toBeUndefined();
    expect(element.props.color).toBe("blue");
  });

  it.each(Object.entries(MANTINE_FALLBACKS))(
    "colors %s from its Docmost status color, falling back to the light %s Badge in dark",
    (color, mantine) => {
      renderPill(<StatusPill color={color as DocmostStatusColor}>Status</StatusPill>);
      const root = rootOf("Status");
      expect(root.style.getPropertyValue("--badge-bg")).toBe(
        `var(--docmost-status-${color}-bg, var(--mantine-color-${mantine}-light))`,
      );
      expect(root.style.getPropertyValue("--badge-color")).toBe(
        `var(--docmost-status-${color}-text, var(--mantine-color-${mantine}-light-color))`,
      );
    },
  );

  it("passes Badge props such as styles and class names through", () => {
    renderPill(
      <StatusPill color="neutral" className="cell-status" style={{ flexShrink: 0 }} data-testid="pill">
        Converting
      </StatusPill>,
    );
    const root = screen.getByTestId("pill");
    expect(root.classList).toContain(classes.root);
    expect(root.classList).toContain("cell-status");
    expect(root.style.flexShrink).toBe("0");
  });
});

describe("statusPillColors", () => {
  it("builds the light value with the dark fallback for each color", () => {
    expect(statusPillColors("neutral")).toEqual({
      background: "var(--docmost-status-neutral-bg, var(--mantine-color-gray-light))",
      color: "var(--docmost-status-neutral-text, var(--mantine-color-gray-light-color))",
    });
    expect(statusPillColors("orange")).toEqual({
      background: "var(--docmost-status-orange-bg, var(--mantine-color-orange-light))",
      color: "var(--docmost-status-orange-text, var(--mantine-color-orange-light-color))",
    });
    expect(statusPillColors("red")).toEqual({
      background: "var(--docmost-status-red-bg, var(--mantine-color-red-light))",
      color: "var(--docmost-status-red-text, var(--mantine-color-red-light-color))",
    });
  });
});

describe("toStatusPillColor", () => {
  it("maps the Mantine colors status Badges use to a status color", () => {
    expect(toStatusPillColor("gray")).toBe("neutral");
    expect(toStatusPillColor("blue")).toBe("blue");
    expect(toStatusPillColor("violet")).toBe("violet");
    expect(toStatusPillColor("grape")).toBe("violet");
    expect(toStatusPillColor("indigo")).toBe("violet");
    expect(toStatusPillColor("orange")).toBe("orange");
    expect(toStatusPillColor("green")).toBe("green");
    expect(toStatusPillColor("teal")).toBe("green");
    expect(toStatusPillColor("yellow")).toBe("yellow");
    expect(toStatusPillColor("red")).toBe("red");
  });

  it("has no status color for other colors, which keep their Badge", () => {
    expect(toStatusPillColor("pink")).toBeNull();
    expect(toStatusPillColor("var(--mantine-color-blue-5)")).toBeNull();
  });
});
