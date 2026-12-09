import type { ReactNode } from "react";
import { Button, MantineProvider, Modal } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ModalFooter } from "./modal-footer";
import classes from "./modal-footer.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderFooter = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

describe("ModalFooter", () => {
  it("renders the actions in the footer container", () => {
    renderFooter(
      <ModalFooter>
        <Button variant="default">Cancel</Button>
        <Button>Save</Button>
      </ModalFooter>,
    );
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    expect(footer.classList.contains(classes.root)).toBe(true);
    expect(Array.from(footer.querySelectorAll("button")).map((button) => button.textContent)).toEqual([
      "Cancel",
      "Save",
    ]);
  });

  it("puts the left section before the actions, in its own slot, only when given", () => {
    const { rerender } = renderFooter(
      <ModalFooter leftSection={<Button variant="subtle" color="red">Delete</Button>}>
        <Button>Save</Button>
      </ModalFooter>,
    );
    const left = screen.getByRole("button", { name: "Delete" }).parentElement as HTMLElement;
    expect(left.classList.contains(classes.left)).toBe(true);
    expect(left.nextElementSibling).toBe(screen.getByRole("button", { name: "Save" }));

    rerender(
      <MantineProvider env="test">
        <ModalFooter>
          <Button>Save</Button>
        </ModalFooter>
      </MantineProvider>,
    );
    expect(document.querySelector(`.${classes.left}`)).toBeNull();
  });

  it("keeps every button prop, handler, type, disabled and loading state", () => {
    const onCancel = vi.fn();
    renderFooter(
      <ModalFooter>
        <Button variant="default" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled>
          Save
        </Button>
        <Button loading>Export</Button>
      </ModalFooter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.type).toBe("submit");
    expect(save.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Export" }).getAttribute("data-loading")).toBe("true");
  });

  it("submits the surrounding form from a submit button and not from a plain one", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    renderFooter(
      <form onSubmit={onSubmit}>
        <ModalFooter>
          <Button type="button" variant="default">
            Cancel
          </Button>
          <Button type="submit">Create</Button>
        </ModalFooter>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("passes a class name and other attributes to the container", () => {
    renderFooter(
      <ModalFooter className="extra" data-testid="footer">
        <Button>Save</Button>
      </ModalFooter>,
    );
    const footer = screen.getByTestId("footer");
    expect(footer.classList.contains(classes.root)).toBe(true);
    expect(footer.classList.contains("extra")).toBe(true);
  });

  it("sits in the modal body after the content", () => {
    renderFooter(
      <Modal opened onClose={vi.fn()} title="Edit group">
        <p>Fields</p>
        <ModalFooter>
          <Button>Save</Button>
        </ModalFooter>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Edit group" });
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    expect(dialog.contains(footer)).toBe(true);
    expect(footer.previousElementSibling?.textContent).toBe("Fields");
  });
});
