import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, Modal } from "@mantine/core";
import { Spotlight } from "@mantine/spotlight";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layeredModal } from "./Modal";
import classes from "./Modal.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const parts = ["root", "overlay", "content", "header", "title", "close", "body"] as const;

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderWithTheme = (node: ReactNode) =>
  render(
    <MantineProvider env="test" theme={createTheme({ components: { Modal: layeredModal } })}>
      {node}
    </MantineProvider>,
  );

describe("layeredModal", () => {
  it("styles every part except when unstyled, and sets no default props", () => {
    expect(layeredModal.classNames(theme, {}, undefined)).toEqual(
      Object.fromEntries(parts.map((part) => [part, classes[part]])),
    );
    expect(layeredModal.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    expect(layeredModal.defaultProps).toBeUndefined();
  });

  it("reaches the parts of a Modal", () => {
    renderWithTheme(
      <Modal opened onClose={vi.fn()} title="Create group" closeButtonProps={{ "aria-label": "Close" }}>
        Body
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Create group" });
    expect(dialog.classList.contains(classes.content)).toBe(true);
    expect(screen.getByRole("heading", { name: "Create group" }).classList.contains(classes.title)).toBe(true);
    expect(screen.getByRole("button", { name: "Close" }).classList.contains(classes.close)).toBe(true);
    expect(screen.getByText("Body").classList.contains(classes.body)).toBe(true);
  });

  it("reaches the parts of a composed Modal.Root", () => {
    renderWithTheme(
      <Modal.Root opened onClose={vi.fn()}>
        <Modal.Overlay />
        <Modal.Content>
          <Modal.Header>
            <Modal.Title>Move page</Modal.Title>
          </Modal.Header>
          <Modal.Body>Body</Modal.Body>
        </Modal.Content>
      </Modal.Root>,
    );
    expect(screen.getByRole("dialog", { name: "Move page" }).classList.contains(classes.content)).toBe(true);
    expect(screen.getByText("Body").classList.contains(classes.body)).toBe(true);
  });

  it("never reaches Spotlight, which renders Modal under its own theme name", () => {
    const { baseElement } = renderWithTheme(<Spotlight forceOpened actions={[]} />);
    expect(baseElement.querySelector(".mantine-Spotlight-content")).not.toBeNull();
    for (const part of parts) {
      expect(baseElement.querySelector(`.${classes[part]}`)).toBeNull();
    }
  });
});
