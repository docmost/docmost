import type { ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Tag } from "./tag";
import classes from "./tag.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderTag = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

const rootOf = (label: string) => screen.getByText(label).closest(`.${classes.root}`) as HTMLElement;

describe("Tag", () => {
  it("is neutral by default: the ghost background and secondary text, today's gray light Badge in dark", () => {
    renderTag(<Tag>Archived</Tag>);
    const root = rootOf("Archived");
    expect(root.style.getPropertyValue("--badge-bg")).toBe("var(--docmost-hover-ghost, var(--mantine-color-gray-light))");
    expect(root.style.getPropertyValue("--badge-color")).toBe(
      "var(--docmost-text-secondary, var(--mantine-color-gray-light-color))",
    );
    expect(root.textContent).toBe("Archived");
  });

  it("shows no icon when neutral", () => {
    renderTag(<Tag variant="neutral">Beta</Tag>);
    expect(rootOf("Beta").querySelector("svg")).toBeNull();
  });

  it("marks internal content with the yellow status colors, today's yellow light Badge in dark", () => {
    renderTag(<Tag variant="internal">Internal</Tag>);
    const root = rootOf("Internal");
    expect(root.style.getPropertyValue("--badge-bg")).toBe(
      "var(--docmost-status-yellow-bg, var(--mantine-color-yellow-light))",
    );
    expect(root.style.getPropertyValue("--badge-color")).toBe(
      "var(--docmost-status-yellow-text, var(--mantine-color-yellow-light-color))",
    );
  });

  it("puts an eye-off icon before the internal label, hidden from screen readers", () => {
    renderTag(<Tag variant="internal">Internal</Tag>);
    const icon = rootOf("Internal").querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon.classList).toContain("tabler-icon-eye-off");
    expect(icon.classList).toContain(classes.icon);
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.compareDocumentPosition(screen.getByText("Internal")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("requires a text label", () => {
    // @ts-expect-error a tag always says what it labels
    const missing = <Tag />;
    expect(missing.props.children).toBeUndefined();
  });

  it("passes Badge props such as margins and styles through", () => {
    renderTag(
      <Tag mt={2} style={{ whiteSpace: "nowrap" }} data-testid="tag">
        SAML
      </Tag>,
    );
    const root = screen.getByTestId("tag");
    expect(root.classList).toContain(classes.root);
    expect(root.style.whiteSpace).toBe("nowrap");
  });
});
