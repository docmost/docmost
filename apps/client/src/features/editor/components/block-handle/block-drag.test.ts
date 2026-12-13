import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { DragHandlePlugin, normalizeNestedOptions } from "@tiptap/extension-drag-handle";
import { Callout, TransclusionSource } from "@docmost/editor-ext";
import { mainExtensions } from "../../extensions/extensions";
import type { Block } from "./block-actions";
import { nestedOptions, startBlockDrag } from "./block-drag";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

beforeAll(() => {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Element.prototype.scrollIntoView = () => {};
});

let editor: Editor;
let handle: HTMLElement;
let target: Block | null;

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

async function mount(...content: JSONContent[]) {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    // Use the source's DOM renderer so jsdom has a contentDOM for its children.
    extensions: mainExtensions.map((extension) => {
      if (extension.name === "transclusionSource") return TransclusionSource;
      if (extension.name === "callout") return Callout;
      return extension;
    }),
    content: { type: "doc", content: [...content, paragraph("End")] },
  });
  // Let UniqueID finish initializing node attributes before measuring the view.
  await new Promise((resolve) => editor.on("create", resolve));
  handle = document.createElement("div");
  target = null;
  const { plugin } = DragHandlePlugin({
    editor,
    element: handle,
    nestedOptions: normalizeNestedOptions(nestedOptions),
    onNodeChange({ node, pos }) {
      target = node ? { node, pos } : null;
    },
  });
  editor.registerPlugin(plugin);
  handle.addEventListener("dragstart", (e) => startBlockDrag(editor, target, e), true);
  for (const child of editor.view.dom.children) {
    child.getBoundingClientRect = () => new DOMRect(0, 0, 200, 30);
  }
}

afterEach(() => {
  handle?.dispatchEvent(new Event("dragend", { bubbles: true }));
  editor?.destroy();
  document.body.replaceChildren();
});

// Simulate both PM hit coordinates. In the lower half of an atom 'pos' is
// after it and 'inside' is the position of the node view under the pointer.
async function hover(inside: number, pos = inside + 1) {
  editor.view.posAtCoords = () => ({ pos, inside });
  editor.view.dom.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: 8 }));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function drag(expectedPreview?: HTMLElement) {
  const data = new Map<string, string>();
  const dataTransfer = {
    clearData: () => data.clear(),
    setData: (type: string, value: string) => data.set(type, value),
    setDragImage: vi.fn(),
    files: [],
  };
  const init = { bubbles: true, cancelable: true };
  handle.dispatchEvent(Object.assign(new Event("dragstart", init), { dataTransfer }));
  expect(data.get("text/html")).toContain("data-pm-slice");
  expect(data.has("text/plain")).toBe(true);
  expect(dataTransfer.setDragImage).toHaveBeenCalledOnce();
  if (expectedPreview) expect(dataTransfer.setDragImage.mock.calls[0][0]).toBe(expectedPreview);
  return function dropAt(pos: number) {
    editor.view.posAtCoords = () => ({ pos, inside: -1 });
    const drop = Object.assign(new Event("drop", init), { dataTransfer, clientX: 10, clientY: 8 });
    editor.view.dom.dispatchEvent(drop);
    handle.dispatchEvent(new Event("dragend", init));
    editor.state.doc.check();
    expect(editor.view.dragging).toBeNull();
  };
}

describe("Docmost block drag targets", () => {
  it("previews only the synced body while moving the entire reference", async () => {
    await mount(paragraph("A"), {
      type: "transclusionReference",
      attrs: { transclusionId: "original", sourcePageId: "page" },
    }, paragraph("B"));
    const reference = editor.state.doc.child(1);
    const element = editor.view.nodeDOM(3) as HTMLElement;
    element.innerHTML = '<div data-node-view-wrapper><div>Toolbar</div><div data-drag-preview>Synced text</div></div>';
    const body = element.querySelector<HTMLElement>("[data-drag-preview]")!;
    await hover(3, 4);
    drag(body)(7);
    expect(editor.state.doc.child(2).eq(reference)).toBe(true);
    expect(editor.state.doc.textContent).toBe("ABEnd");
  });

  it("moves an empty line without showing duplicate placeholders", async () => {
    await mount({ type: "paragraph" }, { type: "paragraph" }, paragraph("A"));
    const second = editor.state.doc.child(1);
    await hover(2);
    const drop = drag();
    expect(editor.view.dom.querySelectorAll("[data-placeholder]")).toHaveLength(0);
    drop(7);
    expect(editor.state.doc.child(2).eq(second)).toBe(true);
    expect(editor.state.doc.childCount).toBe(4);
  });

  it.each([
    "image", "video", "audio", "pdf", "attachment", "embed", "youtube",
    "drawio", "excalidraw", "base", "microsoftFile", "microsoftFolder",
    "integrationCard", "linkCard", "mathBlock", "pageBreak", "horizontalRule",
    "recentlyUpdated", "itemsByLabel", "subpages", "transclusionReference",
  ])("drags the entire %s from its lower half past a sibling", async (type) => {
    await mount({ type, attrs: { src: "https://example.com/video", transclusionId: "abc", sourcePageId: "page" } },
      { type: "horizontalRule" });
    const first = editor.state.doc.firstChild!;
    expect(first.type.name).toBe(type);
    await hover(0, first.nodeSize);
    expect(target?.pos).toBe(0);
    const drop = drag();
    expect(editor.view.dragging?.slice.content.firstChild?.eq(first)).toBe(true);
    drop(first.nodeSize + 1);
    expect(editor.state.doc.child(1).eq(first)).toBe(true);
    expect(editor.state.doc.childCount).toBe(3);
  });

  it("keeps the target inside a synced source across unrelated edits", async () => {
    await mount({
      type: "transclusionSource",
      attrs: { id: "original" },
      content: [paragraph("A"), paragraph("B")],
    });
    await hover(1);
    expect(target?.pos).toBe(1);
    editor.view.dispatch(editor.state.tr.insertText("!", editor.state.doc.content.size - 1));
    expect(target?.pos).toBe(1);
    drag()(7);
    const source = editor.state.doc.firstChild!;
    expect(source.attrs.id).toBe("original");
    expect(source.textContent).toBe("BA");
  });

  it("keeps the grip aligned when an edit above a hovered synced paragraph shifts it", async () => {
    await mount(paragraph("A"), {
      type: "transclusionSource",
      content: [paragraph("B"), paragraph("C")],
    });
    await hover(4);
    const original = target!.node;
    editor.view.dispatch(editor.state.tr.insertText("!", 2));
    expect(target?.pos).toBe(5);
    expect(target?.node).toBe(original);
    drag()(11);
    expect(editor.state.doc.textContent).toBe("A!CBEnd");
  });

  it("drags a whole synced source from its padding with its reference ID", async () => {
    await mount({ type: "transclusionSource", attrs: { id: "source" }, content: [paragraph("A")] }, paragraph("B"));
    await hover(0);
    expect(target?.node.type.name).toBe("transclusionSource");
    drag()(8);
    expect(editor.state.doc.child(1).attrs.id).toBe("source");
    expect(editor.state.doc.textContent).toBe("BAEnd");
  });

  it("drags a nested table as one node even over its cell text", async () => {
    const table = { type: "table", content: [
      { type: "tableRow", content: [{ type: "tableCell", content: [paragraph("Cell")] }] },
    ] };
    await mount({ type: "transclusionSource", content: [table, paragraph("B")] });
    await hover(4);
    expect(target?.node.type.name).toBe("table");
    const after = editor.state.doc.firstChild!.nodeSize;
    drag()(after);
    expect(editor.state.doc.child(1).type.name).toBe("table");
    expect(editor.state.doc.textContent).toBe("BCellEnd");
  });

  it.each([
    "mention", "status", "date", "mathInline", "integrationMention", "linkMention", "templatePlaceholder",
  ])("moves the containing paragraph when hovering a %s", async (type) => {
    await mount({ type: "paragraph", content: [{ type }, { type: "text", text: "A" }] }, paragraph("B"));
    const first = editor.state.doc.firstChild!;
    expect(first.firstChild!.type.name).toBe(type);
    await hover(1);
    expect(target?.pos).toBe(0);
    drag()(first.nodeSize + 3);
    expect(editor.state.doc.child(1).eq(first)).toBe(true);
  });

  it.each(["orderedList", "bulletList", "taskList"])(
    "reorders %s items in place without splitting or nesting the list",
    async (type) => {
      const item = type === "taskList" ? "taskItem" : "listItem";
      await mount({
        type,
        content: ["A", "B", "C"].map((text) => ({
          type: item,
          attrs: { checked: text === "C" },
          content: [paragraph(text)],
        })),
      });
      const original = editor.state.doc.firstChild!;
      await hover(12);
      expect(target?.node.type.name).toBe(item);
      const first = editor.view.nodeDOM(1) as HTMLElement;
      first.getBoundingClientRect = () => new DOMRect(0, 0, 200, 30);
      drag()(3);
      const list = editor.state.doc.firstChild!;
      expect(editor.state.doc.childCount).toBe(2);
      expect(list.firstChild!.eq(original.lastChild!)).toBe(true);
      expect(list.textContent).toBe("CAB");
    },
  );

  it("keeps an ordered item numbered outside its list", async () => {
    const items = ["A", "B"].map((text) => ({ type: "listItem", content: [paragraph(text)] }));
    await mount({ type: "orderedList", content: items }, paragraph("C"));
    await hover(2);
    drag()(15);
    expect(editor.state.doc.child(2).type.name).toBe("orderedList");
    expect(editor.state.doc.textContent).toBe("BCAEnd");
  });

  it.each(["callout", "blockquote"])("moves the %s with its first line", async (type) => {
    await mount({ type, content: [paragraph("A"), paragraph("B")] }, paragraph("C"));
    await hover(1);
    expect(target?.node.type.name).toBe(type);
    drag()(11);
    expect(editor.state.doc.textContent).toBe("CABEnd");
    expect(editor.state.doc.child(1).type.name).toBe(type);
  });

  it("moves columns together from their outside edge", async () => {
    const columns = ["A", "B"].map((text) => ({ type: "column", content: [paragraph(text)] }));
    await mount({ type: "columns", content: columns }, paragraph("C"));
    await hover(0);
    expect(target?.node.type.name).toBe("columns");
    drag()(15);
    expect(editor.state.doc.textContent).toBe("CABEnd");
    expect(editor.state.doc.child(1).childCount).toBe(2);
  });

  it("keeps a code block and its language together", async () => {
    await mount({
      type: "codeBlock", attrs: { language: "js" }, content: [{ type: "text", text: "abc" }],
    }, paragraph("C"));
    await hover(0);
    drag()(8);
    expect(editor.state.doc.textContent).toBe("CabcEnd");
    expect(editor.state.doc.child(1).attrs.language).toBe("js");
  });

  it("moves a text selection spanning adjacent paragraphs as a unit", async () => {
    await mount(paragraph("AA"), paragraph("BB"), paragraph("CC"));
    editor.commands.setTextSelection({ from: 1, to: 7 });
    await hover(0);
    drag()(12);
    expect(editor.state.doc.textContent).toBe("CCAABBEnd");
  });
});
