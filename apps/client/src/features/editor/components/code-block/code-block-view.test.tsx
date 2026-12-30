import { MantineProvider } from "@mantine/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CustomCodeBlock } from "@docmost/editor-ext";
import { NodeSelection } from "@tiptap/pm/state";
import {
  Editor,
  EditorContent,
  type JSONContent,
  type NodeViewProps,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { createLowlight } from "lowlight";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { focusPageEditorStart } from "../../title-editor.utils";
import CodeBlockView from "./code-block-view";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (value: string) => value }),
}));

vi.mock("@/features/editor/components/code-block/mermaid-view.tsx", () => ({
  default: () => null,
}));

const BLOCK_POS = 10;
const BLOCK_SIZE = 20;

function setMediaMatch() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function createEditor(isEditable: boolean) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    isEditable,
    state: { selection: { from: 0, to: 0 } },
    on(event: string, listener: () => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
    },
    off(event: string, listener: () => void) {
      listeners.get(event)?.delete(listener);
    },
    listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
    select(from: number, to = from) {
      this.state.selection = { from, to };
      act(() => listeners.get("selectionUpdate")?.forEach((listener) => listener()));
    },
  };
}

function renderView(language: string | null, { editable = true } = {}) {
  const editor = createEditor(editable);
  const getPos = vi.fn(() => BLOCK_POS);
  const updateAttributes = vi.fn();
  const view = (nextLanguage: string | null) => (
    <MantineProvider>
      <CodeBlockView
        {...({
          editor,
          getPos,
          node: {
            attrs: { language: nextLanguage },
            nodeSize: BLOCK_SIZE,
            textContent: "graph TD; A-->B",
          },
          updateAttributes,
          extension: {
            options: {
              lowlight: { listLanguages: () => ["javascript", "mermaid"] },
            },
          },
        } as unknown as NodeViewProps)}
      />
    </MantineProvider>
  );
  const rendered = render(view(language));

  return {
    editor,
    getPos,
    updateAttributes,
    block: () => rendered.container.querySelector(".codeBlock"),
    source: () => rendered.container.querySelector("pre"),
    languagePicker: () =>
      rendered.container.querySelector<HTMLInputElement>("input"),
    copyButton: () =>
      rendered.container.querySelector('button[aria-label="Copy"]'),
    setLanguage: (next: string) => rendered.rerender(view(next)),
  };
}

const paragraph: JSONContent = {
  type: "paragraph",
  content: [{ type: "text", text: "after" }],
};
const diagram: JSONContent = {
  type: "codeBlock",
  attrs: { language: "mermaid" },
  content: [{ type: "text", text: "graph TD; A-->B" }],
};

async function nextFrame() {
  await act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
}

async function renderEditor(content: JSONContent[]) {
  const editor = new Editor({
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      CustomCodeBlock.configure({
        view: CodeBlockView,
        lowlight: createLowlight(),
      }),
    ],
    content: { type: "doc", content },
  });
  const { container } = render(
    <MantineProvider>
      <EditorContent editor={editor} />
    </MantineProvider>,
  );
  await nextFrame();
  return { editor, source: () => container.querySelector("pre") };
}

// what the slash menu and the toolbar run
async function insertDiagram(editor: Editor) {
  await act(async () => {
    editor
      .chain()
      .focus()
      .setCodeBlock({ language: "mermaid" })
      .insertContent("flowchart LR\n    A --> B")
      .run();
  });
}

describe("CodeBlockView", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    Element.prototype.scrollIntoView ??= () => {};
    Range.prototype.getBoundingClientRect ??= () => new DOMRect();
    Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
  });
  beforeEach(setMediaMatch);
  afterEach(cleanup);
  afterAll(() => vi.unstubAllGlobals());

  it("shows the source of a mermaid block only while the selection is in it", () => {
    const { editor, source } = renderView("mermaid");
    expect(source().hidden).toBe(true);

    editor.select(BLOCK_POS + 3);
    expect(source().hidden).toBe(false);

    editor.select(BLOCK_POS + BLOCK_SIZE + 5);
    expect(source().hidden).toBe(true);
  });

  it("shows the source of a mermaid block when the selection ends in it", () => {
    const { editor, source } = renderView("mermaid");

    editor.select(2, BLOCK_POS + 4);

    expect(source().hidden).toBe(false);
  });

  it("keeps the source visible when the block with the caret becomes mermaid", () => {
    const { editor, source, setLanguage } = renderView("javascript");
    editor.select(BLOCK_POS + 3);
    expect(source().hidden).toBe(false);

    setLanguage("mermaid");

    expect(source().hidden).toBe(false);
  });

  it("hides the source when a block without the caret becomes mermaid", () => {
    const { editor, source, setLanguage } = renderView("javascript");
    editor.select(BLOCK_POS + BLOCK_SIZE + 5);

    setLanguage("mermaid");

    expect(source().hidden).toBe(true);
  });

  it("shows the source of a mermaid block created at the caret", async () => {
    const { editor, source } = await renderEditor([{ type: "paragraph" }]);
    act(() => editor.view.focus());

    await insertDiagram(editor);

    expect(source().hidden).toBe(false);
  });

  it("shows the source of a mermaid block created from a menu that has the focus", async () => {
    const { editor, source } = await renderEditor([{ type: "paragraph" }]);
    expect(editor.isFocused).toBe(false);

    await insertDiagram(editor);
    await nextFrame();

    expect(editor.isFocused).toBe(true);
    expect(source().hidden).toBe(false);
  });

  it("keeps the source hidden when a page starts with a mermaid block", async () => {
    const { editor, source } = await renderEditor([diagram, paragraph]);

    expect(editor.state.selection.$from.parent.type.name).toBe("codeBlock");
    expect(source().hidden).toBe(true);
  });

  it("shows the source when the title moves the caret into a leading mermaid block", async () => {
    const { editor, source } = await renderEditor([diagram, paragraph]);

    act(() => focusPageEditorStart(editor));
    await nextFrame();

    expect(source().hidden).toBe(false);
  });

  it("shows the source when Tab moves into a page that starts with a mermaid block", async () => {
    const { editor, source } = await renderEditor([diagram, paragraph]);

    // the focus moves on key down, so the key comes up in the page
    fireEvent.focus(editor.view.dom);
    fireEvent.keyUp(editor.view.dom, { key: "Tab" });
    await nextFrame();

    expect(source().hidden).toBe(false);
  });

  it("keeps the source hidden while a click focuses a page that starts with a mermaid block", async () => {
    const { editor, source } = await renderEditor([diagram, paragraph]);

    // the browser moves the caret to the click only after this event
    fireEvent.focus(editor.view.dom);
    await nextFrame();

    expect(editor.isFocused).toBe(true);
    expect(source().hidden).toBe(true);
  });

  it("keeps the source hidden when a mermaid block is dropped", async () => {
    const { editor, source } = await renderEditor([diagram, paragraph]);
    act(() => editor.view.focus());

    await act(async () => {
      const { tr, doc } = editor.state;
      const block = doc.firstChild;
      const target = doc.content.size - block.nodeSize;
      tr.delete(0, block.nodeSize).insert(target, block);
      editor.view.dispatch(
        tr.setSelection(NodeSelection.create(tr.doc, target)),
      );
    });
    await nextFrame();

    expect(source().hidden).toBe(true);
  });

  it("does not follow the selection for other languages", () => {
    const { editor, getPos } = renderView("javascript");
    getPos.mockClear();

    editor.select(BLOCK_POS + 3);

    expect(editor.listenerCount("selectionUpdate")).toBe(0);
    expect(getPos).not.toHaveBeenCalled();
  });

  it("offers the language picker on editable pages", () => {
    const { languagePicker } = renderView("javascript");

    expect(languagePicker().value).toBe("javascript");
  });

  it("shows auto as the chosen language when none is set", () => {
    const { languagePicker } = renderView(null);

    expect(languagePicker().value).toBe("auto");
  });

  it("switches the language back to auto", async () => {
    const { languagePicker, updateAttributes } = renderView("javascript");

    fireEvent.click(languagePicker());
    fireEvent.click(await screen.findByRole("option", { name: "auto" }));

    expect(updateAttributes).toHaveBeenCalledWith({ language: null });
    expect(languagePicker().value).toBe("auto");
  });

  it("shows the language as text instead of a picker on read-only pages", () => {
    const { block, languagePicker } = renderView("javascript", {
      editable: false,
    });

    expect(languagePicker()).toBeNull();
    expect(block().textContent).toBe("javascript");
  });

  it("shows no language on read-only pages when none is set", () => {
    const { block, languagePicker, copyButton } = renderView(null, {
      editable: false,
    });

    expect(languagePicker()).toBeNull();
    expect(block().textContent).toBe("");
    expect(copyButton()).not.toBeNull();
  });

  it("puts the controls inside the code so its first line wraps around them", () => {
    const { source, copyButton } = renderView("javascript");

    expect(source().contains(copyButton())).toBe(true);
  });

  it("keeps the controls above a diagram while its source is hidden", () => {
    const { editor, source, copyButton } = renderView("mermaid");
    expect(source().hidden).toBe(true);
    expect(copyButton()).not.toBeNull();
    expect(source().contains(copyButton())).toBe(false);

    editor.select(BLOCK_POS + 3);

    expect(source().contains(copyButton())).toBe(true);
  });
});
