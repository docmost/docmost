import { MantineProvider } from "@mantine/core";
import { Editor, type JSONContent } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { Tab, TabLabel, TabPanel, Tabs } from "@docmost/editor-ext";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageEditorBindingAtom } from "@/features/editor/atoms/editor-atoms";
import { mainExtensions } from "@/features/editor/extensions/extensions";
import { FixedToolbar, PageFormattingToolbar } from "./fixed-toolbar";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (label: string) => label }),
}));
vi.mock("@/i18n", () => ({ default: { t: (label: string) => label } }));
vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

const editors: Editor[] = [];

function makeEditor(text: string) {
  const editor = new Editor({
    extensions: [StarterKit, Tabs, Tab, TabLabel, TabPanel],
    content: `<p>${text}</p>`,
  });
  editor.commands.setTextSelection({ from: 1, to: text.length + 1 });
  editors.push(editor);
  return editor;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  cleanup();
  editors.splice(0).forEach((editor) => editor.destroy());
  vi.unstubAllGlobals();
});

it("keeps every control visible and accepts commands only for the current editable page", () => {
  const store = createStore();
  const first = makeEditor("First"),
    second = makeEditor("Second");
  const view = (pageId: string) => (
    <MantineProvider env="test">
      <Provider store={store}>
        <PageFormattingToolbar pageId={pageId} />
      </Provider>
    </MantineProvider>
  );
  const bind = (pageId: string, editor: Editor, editable: boolean) =>
    act(() => {
      store.set(pageEditorBindingAtom, { pageId, editor, editable });
    });

  bind("first", first, true);
  const { rerender } = render(view("first"));
  const toolbar = screen.getByRole("toolbar");
  const labels = () =>
    [...toolbar.querySelectorAll("button")].map(
      (button) => button.getAttribute("aria-label") ?? button.textContent,
    );
  const initial = labels();
  expect(initial).toContain("Bold");
  fireEvent.click(within(toolbar).getByRole("button", { name: "Normal text" }));
  expect(screen.getByRole("menu")).toBeTruthy();

  rerender(view("second"));
  expect(screen.getByRole("toolbar")).toBe(toolbar);
  expect(labels()).toEqual(initial);
  expect(toolbar.getAttribute("aria-disabled")).toBe("true");
  expect(toolbar.querySelector("[inert]")).toBeTruthy();
  expect(
    toolbar.querySelector('[aria-label="Bold"]')!.hasAttribute("disabled"),
  ).toBe(false);
  expect(screen.queryByRole("menu")).toBeNull();
  const clickBold = () =>
    fireEvent.click(toolbar.querySelector('[aria-label="Bold"]')!);
  clickBold();
  expect(first.getHTML()).toBe("<p>First</p>");

  bind("second", second, false);
  clickBold();
  expect(second.getHTML()).toBe("<p>Second</p>");
  bind("second", second, true);
  expect(toolbar.hasAttribute("aria-disabled")).toBe(false);
  clickBold();
  expect(second.getHTML()).toBe("<p><strong>Second</strong></p>");
  expect(first.getHTML()).toBe("<p>First</p>");
});

describe("controls that can't apply to the selection", () => {
  const paragraph = (text: string): JSONContent => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  const codeBlock: JSONContent = {
    type: "codeBlock",
    content: [{ type: "text", text: "Code" }],
  };
  const tableWith = (text: string): JSONContent => ({
    type: "table",
    content: [
      {
        type: "tableRow",
        content: [{ type: "tableCell", content: [paragraph(text)] }],
      },
    ],
  });

  function editorAt(content: JSONContent[], cursorText: string) {
    const editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: mainExtensions,
      content: { type: "doc", content },
    });
    editors.push(editor);
    let cursor = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.text === cursorText) cursor = pos + 1;
    });
    editor.commands.setTextSelection(cursor);
    return editor;
  }

  function editorWithSelectedImage() {
    const editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: mainExtensions,
      content: {
        type: "doc",
        content: [
          paragraph("Before"),
          { type: "image", attrs: { src: "/a.png" } },
        ],
      },
    });
    editors.push(editor);
    const imagePos = editor.state.doc.child(0).nodeSize;
    editor.view.dispatch(
      editor.state.tr.setSelection(
        NodeSelection.create(editor.state.doc, imagePos),
      ),
    );
    return editor;
  }

  function showToolbar(editor: Editor) {
    render(
      <MantineProvider env="test">
        <FixedToolbar editor={editor} withSpacer={false} />
      </MantineProvider>,
    );
    return screen.getByRole("toolbar");
  }

  const disabled = (element: HTMLElement) =>
    (element as HTMLButtonElement).disabled;

  function buttonStates(toolbar: HTMLElement, names: string[]) {
    return Object.fromEntries(
      names.map((name) => [
        name,
        disabled(within(toolbar).getByRole("button", { name })),
      ]),
    );
  }

  function openMenu(toolbar: HTMLElement, name: string) {
    for (const menu of screen.queryAllByRole("menu")) {
      fireEvent.keyDown(menu, { key: "Escape" });
    }
    fireEvent.click(within(toolbar).getByRole("button", { name }));
  }

  function menuItemStates(names: string[]) {
    const menu = screen.getByRole("menu");
    return Object.fromEntries(
      names.map((name) => [
        name,
        disabled(within(menu).getByRole("menuitem", { name })),
      ]),
    );
  }

  const allDisabled = (names: string[], value: boolean) =>
    Object.fromEntries(names.map((name) => [name, value]));

  const controls = [
    "Bold",
    "Italic",
    "Underline",
    "Bullet List",
    "Numbered List",
    "To-do List",
    "Text color",
    "Text align",
    "Insert media",
    "Mention",
    "Emoji",
    "Columns",
    "Table",
  ];

  it("enables every control in a paragraph", () => {
    const toolbar = showToolbar(editorAt([paragraph("Text")], "Text"));
    expect(buttonStates(toolbar, controls)).toEqual(
      allDisabled(controls, false),
    );
  });

  it("disables formatting and inserts inside a code block", () => {
    const toolbar = showToolbar(editorAt([codeBlock], "Code"));
    expect(buttonStates(toolbar, controls)).toEqual(allDisabled(controls, true));
    const menus = ["Code block", "More inline formatting", "More inserts"];
    expect(buttonStates(toolbar, menus)).toEqual(allDisabled(menus, false));

    openMenu(toolbar, "More inline formatting");
    expect(
      menuItemStates([
        "Strikethrough",
        "Inline code",
        "Subscript",
        "Superscript",
        "Increase indent",
        "Clear formatting",
      ]),
    ).toEqual({
      Strikethrough: true,
      "Inline code": true,
      Subscript: true,
      Superscript: true,
      "Increase indent": true,
      "Clear formatting": false,
    });
  });

  it("keeps block conversions and date available in a code block", () => {
    const toolbar = showToolbar(editorAt([codeBlock], "Code"));
    openMenu(toolbar, "Code block");
    expect(
      menuItemStates(["Text", "Heading 1", "Divider", "Page break"]),
    ).toEqual({
      Text: false,
      "Heading 1": false,
      Divider: true,
      "Page break": true,
    });
    openMenu(toolbar, "More inserts");
    expect(
      menuItemStates(["Date", "Status", "Math inline", "Callout"]),
    ).toEqual({
      Date: false,
      Status: true,
      "Math inline": true,
      Callout: false,
    });
  });

  it("disables inserts that would split a table from inside a cell", () => {
    const toolbar = showToolbar(editorAt([tableWith("Cell")], "Cell"));
    expect(
      buttonStates(toolbar, [
        "Bold",
        "Mention",
        "Insert media",
        "Columns",
        "Table",
      ]),
    ).toEqual({
      Bold: false,
      Mention: false,
      "Insert media": false,
      Columns: true,
      Table: true,
    });
    openMenu(toolbar, "More inserts");
    expect(
      menuItemStates([
        "Tabs",
        "Draw.io",
        "Iframe",
        "Synced block",
        "Callout",
        "Status",
        "Math block",
      ]),
    ).toEqual({
      Tabs: true,
      "Draw.io": true,
      Iframe: true,
      "Synced block": true,
      Callout: false,
      Status: false,
      "Math block": false,
    });
    openMenu(toolbar, "Insert media");
    expect(menuItemStates(["Image", "PDF"])).toEqual({
      Image: false,
      PDF: true,
    });
  });

  it("disables text formatting while an image is selected", () => {
    const toolbar = showToolbar(editorWithSelectedImage());
    expect(
      buttonStates(toolbar, [
        "Bold",
        "Bullet List",
        "Text color",
        "Text align",
        "Mention",
        "Table",
      ]),
    ).toEqual({
      Bold: true,
      "Bullet List": true,
      "Text color": true,
      "Text align": true,
      Mention: true,
      Table: false,
    });
  });
});
