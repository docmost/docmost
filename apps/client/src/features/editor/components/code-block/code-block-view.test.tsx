import { MantineProvider } from "@mantine/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

describe("CodeBlockView", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    Element.prototype.scrollIntoView ??= () => {};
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
