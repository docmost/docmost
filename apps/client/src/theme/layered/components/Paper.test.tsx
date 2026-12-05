import { Card, createTheme, DEFAULT_THEME, Dialog, MantineProvider, mergeMantineTheme, Modal, Paper } from "@mantine/core";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layeredComponents } from "./index";
import { layeredPaper } from "./Paper";
import classes from "./Paper.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderWithTheme = (node: ReactNode) =>
  render(
    <MantineProvider env="test" theme={createTheme({ components: layeredComponents })}>
      {node}
    </MantineProvider>,
  );

describe("layeredPaper", () => {
  it("gives bordered Papers the card class, except when unstyled, with no default props or vars", () => {
    expect(layeredPaper.classNames(theme, { withBorder: true }, undefined)).toEqual({ root: classes.card });
    expect(layeredPaper.classNames(theme, { withBorder: true, shadow: "md", radius: "md" }, undefined)).toEqual({
      root: classes.card,
    });
    expect(layeredPaper.classNames(theme, {}, undefined)).toEqual({});
    expect(layeredPaper.classNames(theme, { shadow: "sm" }, undefined)).toEqual({});
    expect(layeredPaper.classNames(theme, { withBorder: true, unstyled: true }, undefined)).toEqual({});
    expect(layeredPaper.defaultProps).toBeUndefined();
    expect(layeredPaper.vars).toBeUndefined();
  });

  it("reaches a bordered Paper and leaves its radius and shadow props inline, where they win", () => {
    renderWithTheme(
      <>
        <Paper withBorder data-testid="card">
          Card
        </Paper>
        <Paper withBorder radius="md" shadow="md" data-testid="props">
          Props
        </Paper>
        <Paper shadow="sm" data-testid="plain">
          Plain
        </Paper>
      </>,
    );
    const card = screen.getByTestId("card");
    expect(card.classList.contains(classes.card)).toBe(true);
    expect(card.style.getPropertyValue("--paper-radius")).toBe("");
    expect(card.style.getPropertyValue("--paper-shadow")).toBe("");

    const props = screen.getByTestId("props");
    expect(props.classList.contains(classes.card)).toBe(true);
    expect(props.style.getPropertyValue("--paper-radius")).toBe("var(--mantine-radius-md)");
    expect(props.style.getPropertyValue("--paper-shadow")).toBe("var(--mantine-shadow-md)");

    expect(screen.getByTestId("plain").classList.contains(classes.card)).toBe(false);
  });

  it("reaches Card, which renders Paper under the Paper name, only with a border", () => {
    renderWithTheme(
      <>
        <Card withBorder data-testid="bordered">
          Bordered
        </Card>
        <Card shadow="sm" data-testid="shadowed">
          Shadowed
        </Card>
      </>,
    );
    const bordered = screen.getByTestId("bordered");
    expect(bordered.classList.contains("mantine-Card-root")).toBe(true);
    expect(bordered.classList.contains(classes.card)).toBe(true);
    expect(screen.getByTestId("shadowed").classList.contains(classes.card)).toBe(false);
  });

  it("reaches Dialog, bordered by default, and keeps its md shadow", () => {
    renderWithTheme(
      <Dialog opened withinPortal={false} data-testid="dialog">
        Find
      </Dialog>,
    );
    const dialog = screen.getByTestId("dialog");
    expect(dialog.classList.contains(classes.card)).toBe(true);
    expect(dialog.style.getPropertyValue("--paper-shadow")).toBe("var(--mantine-shadow-md)");
  });

  it("never reaches Modal content, which has no border and keeps the modal module's radius", () => {
    renderWithTheme(
      <Modal opened onClose={vi.fn()} title="Create group">
        Body
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Create group" }).classList.contains(classes.card)).toBe(false);
  });
});
