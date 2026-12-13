import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Editor, Node, type JSONContent } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import {
  Details,
  DetailsContent,
  DetailsSummary,
  Tab,
  TabLabel,
  TabPanel,
  Tabs,
} from "@docmost/editor-ext";
import { BlockDrop } from "./drag-handle";
import { DragHandlePlugin, normalizeNestedOptions } from "@tiptap/extension-drag-handle";
import { nestedOptions } from "../components/block-handle/block-drag";

let editor: Editor | null = null;
let element: HTMLElement | null = null;

beforeAll(() => {
  // jsdom has no layout, and scrolling the selection into view measures ranges
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () =>
    ({
      length: 0,
      item: () => null,
      [Symbol.iterator]: function* () {},
    }) as unknown as DOMRectList;
});

afterEach(() => {
  editor?.destroy();
  editor = null;
  element?.remove();
  element = null;
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

// stand-ins for custom nodes the handle drags whole: an atom like a synced
// block reference, and a container like a synced block
const Card = Node.create({
  name: "card",
  group: "block",
  atom: true,
  parseHTML: () => [{ tag: 'div[data-type="card"]' }],
  renderHTML: () => ["div", { "data-type": "card" }],
});
const Box = Node.create({
  name: "box",
  group: "block",
  content: "block+",
  parseHTML: () => [{ tag: 'div[data-type="box"]' }],
  renderHTML: () => ["div", { "data-type": "box" }, 0],
});

// X at 0 and Y at 3, then a one-tab block and a tail paragraph
function setup(
  panel: JSONContent[] = [paragraph("panel")],
  after: JSONContent[] = [],
) {
  element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [
      StarterKit,
      Tabs,
      Tab,
      TabLabel,
      TabPanel,
      Card,
      Box,
      BlockDrop,
    ],
    content: {
      type: "doc",
      content: [
        paragraph("X"),
        paragraph("Y"),
        {
          type: "tabs",
          content: [
            {
              type: "tab",
              attrs: { id: "a" },
              content: [
                { type: "tabLabel", content: [{ type: "text", text: "Alpha" }] },
                { type: "tabPanel", content: panel },
              ],
            },
          ],
        },
        paragraph("tail"),
        ...after,
      ],
    },
  });
  return editor;
}

function panelStart(ed: Editor) {
  let found = -1;
  ed.state.doc.descendants((node, pos) => {
    if (found === -1 && node.type.name === "tabPanel") found = pos + 1;
    return found === -1;
  });
  return found;
}

function panelChildren(ed: Editor) {
  const panel = ed.state.doc.nodeAt(panelStart(ed) - 1)!;
  const out: string[] = [];
  panel.forEach((node) => out.push(node.textContent || node.type.name));
  return out;
}

function childPos(ed: Editor, typeName: string) {
  let found = -1;
  ed.state.doc.descendants((node, pos) => {
    if (found === -1 && node.type.name === typeName) found = pos;
    return found === -1;
  });
  return found;
}

const texts = (ed: Editor) => {
  const out: string[] = [];
  ed.state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textContent);
    return true;
  });
  return out;
};

const dragData = () => ({
  files: [],
  clearData() {},
  setData() {},
  setDragImage() {},
  effectAllowed: "",
});

function dragEvent(type: string, dataTransfer: unknown) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { clientX: 0, clientY: 0, ctrlKey: false, dataTransfer });
  return event;
}

// Exercise Tiptap's real nested hit testing and drag selection with jsdom geometry.
async function startHandleDrag(ed: Editor, blockPos: number, inside = blockPos) {
  const handle = document.createElement("div");
  const { plugin } = DragHandlePlugin({
    editor: ed,
    element: handle,
    nestedOptions: normalizeNestedOptions(nestedOptions),
    onElementDragEnd: () => { ed.view.dragging = null; },
  });
  ed.registerPlugin(plugin);
  for (const child of ed.view.dom.children) {
    child.getBoundingClientRect = () => new DOMRect(0, 0, 200, 30);
  }
  const pos = ed.state.doc.nodeAt(inside)!.isAtom ? inside : inside + 1;
  ed.view.posAtCoords = () => ({ pos, inside });
  ed.view.dom.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: 8 }));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  handle.dispatchEvent(dragEvent("dragstart", dragData()));
  return handle;
}

function startNativeDrag(ed: Editor, blockPos: number) {
  ed.view.dispatch(
    ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, blockPos)),
  );
  ed.view.posAtCoords = () => ({ pos: blockPos + 1, inside: blockPos });
  (ed.view.nodeDOM(blockPos) as HTMLElement).dispatchEvent(
    dragEvent("dragstart", dragData()),
  );
}

function dropAt(ed: Editor, pos: number, dataTransfer?: unknown) {
  ed.view.posAtCoords = () => ({ pos, inside: -1 });
  const drop = new Event("drop", { bubbles: true, cancelable: true });
  Object.assign(drop, { clientX: 10, clientY: 10, dataTransfer });
  ed.view.dom.dispatchEvent(drop);
  return drop;
}

const endDrag = (source: HTMLElement) =>
  source.dispatchEvent(new Event("dragend", { bubbles: true }));

describe("drag handle drops into a tab panel", () => {
  it("leaves drops that did not start in the editor to ProseMirror", () => {
    const ed = setup();
    ed.view.dispatch(
      ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, 0)),
    );
    const before = ed.state.doc;
    const drop = dropAt(ed, panelStart(ed));
    expect(ed.state.doc).toBe(before);
    expect(drop.defaultPrevented).toBe(false);
  });

  it("moves a block dragged by its handle into the panel", async () => {
    const ed = setup();
    const handle = await startHandleDrag(ed, 0);
    const drop = dropAt(ed, panelStart(ed), dragData());
    endDrag(handle);
    expect(texts(ed)).toEqual(["Y", "Alpha", "X", "panel", "tail"]);
    expect(drop.defaultPrevented).toBe(true);
  });

  it("leaves a file dropped in the panel alone after a cancelled handle drag", async () => {
    const ed = setup();
    endDrag(await startHandleDrag(ed, 0));
    const before = ed.state.doc;
    const drop = dropAt(ed, panelStart(ed), {
      files: [new File(["x"], "photo.png", { type: "image/png" })],
      types: ["Files"],
      getData: () => "",
    });
    expect(ed.state.doc).toBe(before);
    expect(drop.defaultPrevented).toBe(false);
  });

  it.each([
    ["after the handle drag ended", true],
    ["when the handle drag never reported its end", false],
  ])(
    "moves a natively dragged block, not the last handle-dragged one, %s",
    async (_, handleDragEnded) => {
      const ed = setup();
      const handle = await startHandleDrag(ed, 0);
      if (handleDragEnded) endDrag(handle);
      startNativeDrag(ed, 3);
      const drop = dropAt(ed, panelStart(ed), dragData());
      endDrag(ed.view.dom);
      expect(texts(ed)).toEqual(["X", "Alpha", "Y", "panel", "tail"]);
      expect(drop.defaultPrevented).toBe(true);
    },
  );

  it("moves the node ProseMirror reports as dragged over the selected one", async () => {
    const ed = setup();
    endDrag(await startHandleDrag(ed, 0));
    expect(ed.state.selection.from).toBe(0);
    const dragged = NodeSelection.create(ed.state.doc, 3);
    ed.view.dragging = {
      slice: dragged.content(),
      move: true,
      node: dragged,
    } as typeof ed.view.dragging;
    const drop = dropAt(ed, panelStart(ed), dragData());
    expect(texts(ed)).toEqual(["X", "Alpha", "Y", "panel", "tail"]);
    expect(drop.defaultPrevented).toBe(true);
  });

  it.each([
    ["an atom", "card", [paragraph("first"), { type: "card" }, paragraph("last")]],
    [
      "a container",
      "box",
      [paragraph("first"), { type: "box", content: [paragraph("boxed")] }, paragraph("last")],
    ],
  ])(
    "moves %s dragged by its handle within the panel, not the whole panel",
    async (_, typeName, panel) => {
      const ed = setup(panel as JSONContent[]);
      const handle = await startHandleDrag(ed, childPos(ed, typeName));
      expect((ed.state.selection as NodeSelection).node.type.name).toBe(typeName);
      const panelEnd = panelStart(ed) + ed.state.doc.nodeAt(panelStart(ed) - 1)!.content.size;
      const drop = dropAt(ed, panelEnd, dragData());
      endDrag(handle);
      const moved = typeName === "box" ? "boxed" : "card";
      expect(panelChildren(ed)).toEqual(["first", "last", moved]);
      expect(drop.defaultPrevented).toBe(true);
    },
  );

  it("refuses to move a tabs block into a tab", async () => {
    const ed = setup(undefined, [
      {
        type: "tabs",
        content: [
          {
            type: "tab",
            attrs: { id: "x" },
            content: [
              { type: "tabLabel", content: [{ type: "text", text: "X" }] },
              { type: "tabPanel", content: [paragraph("x body")] },
            ],
          },
        ],
      },
      paragraph("end"),
    ]);
    const secondTabsPos =
      ed.state.doc.content.size -
      ed.state.doc.lastChild!.nodeSize -
      ed.state.doc.child(ed.state.doc.childCount - 2).nodeSize;
    const before = ed.state.doc;
    const handle = await startHandleDrag(ed, secondTabsPos);
    expect((ed.state.selection as NodeSelection).node.type.name).toBe("tabs");
    const drop = dropAt(ed, panelStart(ed), dragData());
    endDrag(handle);
    expect(ed.state.doc).toBe(before);
    expect(drop.defaultPrevented).toBe(true);
  });
});

describe("drag handle next to a toggle", () => {
  const toggle = (title: string, ...content: JSONContent[]): JSONContent => ({
    type: "details",
    attrs: { open: true },
    content: [
      { type: "detailsSummary", content: [{ type: "text", text: title }] },
      { type: "detailsContent", content },
    ],
  });

  function setupToggle(content: JSONContent[]) {
    element = document.createElement("div");
    document.body.appendChild(element);
    editor = new Editor({
      element,
      extensions: [
        StarterKit,
        Details,
        DetailsSummary,
        DetailsContent,
        BlockDrop,
      ],
      content: { type: "doc", content },
    });
    return editor;
  }

  function textblockPos(ed: Editor, value: string) {
    let found = -1;
    ed.state.doc.descendants((node, pos) => {
      if (found === -1 && node.isTextblock && node.textContent === value) {
        found = pos;
      }
      return found === -1;
    });
    return found;
  }

  it("moves only the body line whose handle was dragged", async () => {
    const ed = setupToggle([
      toggle("T", paragraph("one"), paragraph("two")),
      paragraph("after"),
      paragraph("end"),
    ]);
    const handle = await startHandleDrag(ed, textblockPos(ed, "two"));
    dropAt(ed, textblockPos(ed, "end") + 1, dragData());
    endDrag(handle);
    expect(ed.getJSON().content).toEqual([
      toggle("T", paragraph("one")),
      paragraph("after"),
      paragraph("two"),
      paragraph("end"),
    ]);
  });

  function startTextDrag(ed: Editor, from: number, to: number) {
    ed.view.dispatch(
      ed.state.tr.setSelection(TextSelection.create(ed.state.doc, from, to)),
    );
    ed.view.posAtCoords = () => ({ pos: from, inside: -1 });
    ed.view.dom.dispatchEvent(dragEvent("dragstart", dragData()));
  }

  function loosePieces(ed: Editor) {
    const out: string[] = [];
    ed.state.doc.descendants((node, _pos, parent) => {
      const piece = ["detailsSummary", "detailsContent"].includes(node.type.name);
      if (piece && parent?.type.name !== "details") out.push(node.type.name);
      return true;
    });
    return out;
  }

  it("drops text dragged from a toggle's title into its body as a toggle", () => {
    const ed = setupToggle([
      toggle("T", paragraph("one"), paragraph("two")),
      paragraph("after"),
      paragraph("end"),
    ]);
    startTextDrag(ed, textblockPos(ed, "T") + 1, textblockPos(ed, "one") + 3);
    dropAt(ed, textblockPos(ed, "after") + 6, dragData());
    endDrag(ed.view.dom);
    expect(ed.getJSON().content).toEqual([
      toggle("e", paragraph("two")),
      paragraph("after"),
      toggle("T", paragraph("on")),
      paragraph("end"),
    ]);
  });

  it("completes a nested toggle the drag cut through", () => {
    const ed = setupToggle([
      toggle("Outer", paragraph("one"), toggle("Inner", paragraph("deep"))),
      paragraph("after"),
      paragraph("end"),
    ]);
    startTextDrag(ed, textblockPos(ed, "Outer") + 1, textblockPos(ed, "Inner") + 3);
    dropAt(ed, textblockPos(ed, "after") + 6, dragData());
    endDrag(ed.view.dom);
    expect(ed.getJSON().content!.at(-2)).toEqual(
      toggle("Outer", paragraph("one"), {
        type: "details",
        attrs: { open: true },
        content: [
          { type: "detailsSummary", content: [{ type: "text", text: "In" }] },
          { type: "detailsContent" },
        ],
      }),
    );
    expect(loosePieces(ed)).toEqual([]);
  });

  it("drops text dragged within a toggle's body as plain lines", () => {
    const ed = setupToggle([
      toggle("T", paragraph("one"), paragraph("two")),
      paragraph("end"),
    ]);
    startTextDrag(ed, textblockPos(ed, "one") + 2, textblockPos(ed, "two") + 3);
    dropAt(ed, textblockPos(ed, "end") + 4, dragData());
    endDrag(ed.view.dom);
    expect(ed.getJSON().content).toEqual([
      toggle("T", paragraph("oo")),
      paragraph("endne"),
      paragraph("tw"),
    ]);
  });

  it("moves the whole toggle when the handle's probe lands in its title", async () => {
    const ed = setupToggle([
      paragraph("before"),
      toggle("T", paragraph("body")),
      paragraph("end"),
    ]);
    const toggleAt = childPos(ed, "details");
    const handle = await startHandleDrag(ed, toggleAt, toggleAt + 1);
    dropAt(ed, textblockPos(ed, "before") + 1, dragData());
    endDrag(handle);
    expect(ed.getJSON().content).toEqual([
      toggle("T", paragraph("body")),
      paragraph("before"),
      paragraph("end"),
    ]);
  });
});
