import { Button, Group, MantineProvider, Stack, Text } from "@mantine/core";
import { ModalsProvider, modals } from "@mantine/modals";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { docmostModalsProviderProps } from "./modals-provider";
import classes from "./modals-provider.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  act(() => modals.closeAll());
  cleanup();
});
afterAll(() => vi.unstubAllGlobals());

// The module's footer rule: a Group placed directly in the body as its last child.
const FOOTER_GROUP = ":scope > .mantine-Group-root:last-child";

function renderProvider() {
  render(
    <MantineProvider env="test">
      <ModalsProvider {...docmostModalsProviderProps}>
        <div />
      </ModalsProvider>
    </MantineProvider>,
  );
}

const bodyOf = (dialog: HTMLElement) => dialog.querySelector(`.${classes.body}`) as HTMLElement;

describe("docmostModalsProviderProps", () => {
  it("passes only modal props, adding the body class every modal of the manager gets", () => {
    expect(Object.keys(docmostModalsProviderProps)).toEqual(["modalProps"]);
    expect(docmostModalsProviderProps.modalProps).toEqual({ classNames: { body: classes.body } });
  });

  it("matches the confirm modal's trailing button group and keeps cancel before confirm", () => {
    renderProvider();
    act(() => {
      modals.openConfirmModal({
        title: "Delete space",
        children: <Text size="sm">This cannot be undone.</Text>,
        labels: { confirm: "Delete", cancel: "Cancel" },
        confirmProps: { color: "red" },
      });
    });
    const dialog = screen.getByRole("dialog", { name: "Delete space" });
    const group = bodyOf(dialog).querySelector(FOOTER_GROUP) as HTMLElement;
    expect(group).not.toBeNull();
    expect(Array.from(group.querySelectorAll("button")).map((button) => button.textContent)).toEqual([
      "Cancel",
      "Delete",
    ]);
  });

  it("also matches a confirm modal without children", () => {
    renderProvider();
    act(() => {
      modals.openConfirmModal({ title: "Delete template?", labels: { confirm: "Delete", cancel: "Cancel" } });
    });
    const dialog = screen.getByRole("dialog", { name: "Delete template?" });
    expect(bodyOf(dialog).querySelector(FOOTER_GROUP)).not.toBeNull();
  });

  it("leaves modals.open content alone, whose buttons sit inside its own wrapper", () => {
    renderProvider();
    act(() => {
      modals.open({
        title: "Insert variable",
        children: (
          <form>
            <Stack>
              <Group>
                <Button>Insert</Button>
              </Group>
            </Stack>
          </form>
        ),
      });
    });
    const dialog = screen.getByRole("dialog", { name: "Insert variable" });
    expect(bodyOf(dialog).querySelector(FOOTER_GROUP)).toBeNull();
  });
});
