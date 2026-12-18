import { MantineProvider } from "@mantine/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SearchAndReplace,
  Tab,
  TabLabel,
  TabPanel,
  Tabs,
} from "@docmost/editor-ext";
import SearchAndReplaceDialog from "./search-and-replace-dialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const codes = Array.from({ length: 14 }, (_, i) => `AC0${2250 + i}`);
let editor: Editor;

beforeEach(async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = () => {};
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, SearchAndReplace, Tabs, Tab, TabLabel, TabPanel],
    content: `<p>${codes.join(", ")}</p>`,
  });
  await vi.waitFor(() => expect(editor.isInitialized).toBe(true));
});

afterEach(() => {
  cleanup();
  editor.destroy();
  vi.unstubAllGlobals();
});

function openDialog() {
  render(
    <Provider store={createStore()}>
      <MemoryRouter>
        <MantineProvider env="test">
          <SearchAndReplaceDialog editor={editor} />
        </MantineProvider>
      </MemoryRouter>
    </Provider>,
  );
  act(() => {
    document.dispatchEvent(new CustomEvent("openFindDialogFromEditor"));
  });
  return screen.getByRole<HTMLInputElement>("textbox", { name: "Find" });
}

function counter(input: HTMLInputElement) {
  return input.parentElement?.querySelector('[data-position="right"]')
    ?.textContent;
}

describe("SearchAndReplaceDialog", () => {
  it("counts the matches of the text just typed", () => {
    const input = openDialog();

    fireEvent.change(input, { target: { value: "25" } });
    expect(counter(input)).toBe("1/10");

    fireEvent.change(input, { target: { value: "251" } });
    expect(counter(input)).toBe("1/1");

    fireEvent.change(input, { target: { value: "25" } });
    expect(counter(input)).toBe("1/10");
  });

  it("keeps the count in range after replacing the last match", () => {
    const input = openDialog();
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(counter(input)).toBe("10/10");

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    const replaceInput = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Replace",
    });
    fireEvent.change(replaceInput, { target: { value: "ZZ" } });
    fireEvent.keyDown(replaceInput, { key: "Enter" });

    expect(counter(input)).toBe("9/9");
    expect(
      editor.view.dom.querySelectorAll(".search-result-current"),
    ).toHaveLength(1);
  });
});
