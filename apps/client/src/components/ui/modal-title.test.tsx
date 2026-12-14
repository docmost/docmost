import type { ReactNode } from "react";
import { MantineProvider, Modal } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ModalTitle } from "./modal-title";
import classes from "./modal-title.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderTitle = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

describe("ModalTitle", () => {
  it("renders the title with the caption under it", () => {
    renderTitle(<ModalTitle caption="Copy page to a different space.">Copy page</ModalTitle>);
    const title = screen.getByText("Copy page");
    const caption = screen.getByText("Copy page to a different space.");
    expect(title.classList.contains(classes.title)).toBe(true);
    expect(caption.classList.contains(classes.caption)).toBe(true);
    expect(title.nextElementSibling).toBe(caption);
  });

  it("renders no caption element when none is given", () => {
    const { container } = renderTitle(<ModalTitle>Copy page</ModalTitle>);
    expect(screen.getByText("Copy page")).toBeTruthy();
    expect(container.querySelector(`.${classes.caption}`)).toBeNull();
  });

  it("works as a Modal title, inside the dialog's heading", () => {
    renderTitle(
      <Modal opened onClose={vi.fn()} title={<ModalTitle caption="Roadmap">Rename base</ModalTitle>}>
        Body
      </Modal>,
    );
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading.contains(screen.getByText("Rename base"))).toBe(true);
    expect(heading.contains(screen.getByText("Roadmap"))).toBe(true);
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe(heading.id);
  });
});
