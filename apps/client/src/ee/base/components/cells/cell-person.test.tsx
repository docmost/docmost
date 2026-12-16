import { useState } from "react";
import { MantineProvider } from "@mantine/core";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { referenceStoreAtomFamily } from "@/ee/base/atoms/reference-store-atom";
import type { IBaseProperty } from "@/ee/base/types/base.types";
import { CellPerson } from "./cell-person";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/ee/base/hooks/use-person-search", () => ({
  usePersonSearch: (search: string) =>
    [
      { id: "1", name: "Jo Green", avatarUrl: null },
      { id: "2", name: "Sam Lee", avatarUrl: null },
      { id: "3", name: "Alex Lee", avatarUrl: null },
    ].filter((person) => person.name.includes(search)),
}));

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCell(allowMultiple: boolean, initial: string | null = null) {
  const store = createStore();
  const references = referenceStoreAtomFamily("base");
  if (initial) {
    store.set(references, {
      users: { [initial]: { id: initial, name: null, avatarUrl: null } },
      pages: {},
    });
  }
  const property = {
    pageId: "base",
    type: "person",
    typeOptions: { allowMultiple },
  } as IBaseProperty;
  const onCommit = vi.fn();
  const onValueChange = vi.fn();
  function Editor() {
    const [value, setValue] = useState<unknown>(initial);
    return (
      <CellPerson
        property={property}
        value={value}
        rowId="row"
        isEditing
        onCancel={vi.fn()}
        onCommit={onCommit}
        onValueChange={(next) => {
          setValue(next);
          onValueChange(next);
        }}
      />
    );
  }
  render(
    <Provider store={store}>
      <MantineProvider env="test">
        <Editor />
      </MantineProvider>
    </Provider>,
  );
  return { onCommit, onValueChange, users: () => store.get(references).users };
}

describe("CellPerson", () => {
  it("keeps the search and keyboard position while picking multiple matches", () => {
    const { onCommit, onValueChange, users } = renderCell(true);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Lee" } });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).toHaveBeenLastCalledWith(["2"]);
    expect(input).toHaveProperty("value", "Lee");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).toHaveBeenLastCalledWith(["2", "3"]);
    expect(users()["3"].name).toBe("Alex Lee");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Backspace" });
    expect(onValueChange).toHaveBeenLastCalledWith(["2"]);
    fireEvent.keyDown(input, { key: "Backspace" });
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("keeps the Base display fallback for unnamed people and commits a single ID", () => {
    const { onCommit, onValueChange } = renderCell(false, "12345678-abcd");
    const picker = within(screen.getByRole("dialog"));
    expect(picker.getByText("12345678")).toBeTruthy();
    fireEvent.click(picker.getByText("Jo Green"));
    expect(onCommit).toHaveBeenCalledWith("1");
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
