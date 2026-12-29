import {
  getTableRowOrder,
  installTableColumnOrder,
  getTableHandlePluginSpec,
  TableDndExtension,
  setTableColumnOrder,
} from "@docmost/editor-ext";
import { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { TableKit } from "@tiptap/extension-table";
import { StarterKit } from "@tiptap/starter-kit";
import { Fragment, Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  yDocToProsemirrorJSON,
  ySyncPluginKey,
  yUndoPluginKey,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { afterEach, expect, it } from "vitest";

const editors: Editor[] = [];
const docs: Y.Doc[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  docs.splice(0).forEach((doc) => doc.destroy());
});

function replica(source?: Y.Doc) {
  const doc = new Y.Doc();
  installTableColumnOrder(doc);
  docs.push(doc);
  if (source) Y.applyUpdate(doc, Y.encodeStateAsUpdate(source));
  return doc;
}

function mount(doc: Y.Doc) {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      TableKit,
      TableDndExtension,
      Collaboration.configure({ document: doc }),
    ],
  });
  editors.push(editor);
  return editor;
}

function setup() {
  const doc = replica();
  const editor = mount(doc);
  editor.commands.setContent(
    "<table><tr><td>Aaa</td><td>Bbbbb</td><td>Cccccccc</td></tr></table>",
  );
  const fragment = doc.getXmlFragment("default");
  const row = (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlElement;
  const cells = row.toArray() as Y.XmlElement[];
  const texts = cells.map(
    (cell) => (cell.get(0) as Y.XmlElement).get(0) as Y.XmlText,
  );
  return { doc, editor, fragment, row, cells, texts };
}

function reorder(row: Y.XmlElement, order = [3, 1, 2]) {
  const table = row.parent as Y.XmlElement;
  const orderedRows = new Map<Y.XmlElement, Y.XmlElement[]>();
  for (const child of table.toArray() as Y.XmlElement[]) {
    const cells =
      getTableRowOrder(child)?.children() ??
      (child.toArray() as Y.XmlElement[]);
    orderedRows.set(
      child,
      order.map((column) => cells[column - 1]),
    );
  }
  setTableColumnOrder(table, order, orderedRows);
}

function values(editor: Editor) {
  return editor.state.doc.firstChild!.firstChild!.children.map(
    (cell) => cell.textContent,
  );
}

it("renders a remote column permutation and keeps the text selection on its original cell", () => {
  const { editor, doc, row, fragment, texts } = setup();
  // C begins at position 20 in physical order and 4 in display order.
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, 23, 21),
    ),
  );
  reorder(row);
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  expect([editor.state.selection.anchor, editor.state.selection.head]).toEqual([
    7, 5,
  ]);
  const mapping = ySyncPluginKey.getState(editor.state)!.binding.mapping;
  const relative = absolutePositionToRelativePosition(5, fragment, mapping);
  expect(
    Y.createAbsolutePositionFromRelativePosition(relative, doc)?.type,
  ).toBe(texts[2]);
  const carried = Y.createRelativePositionFromTypeIndex(texts[2], 1, -1);
  expect(
    relativePositionToAbsolutePosition(doc, fragment, carried, mapping),
  ).toBe(5);
  const json = yDocToProsemirrorJSON(doc, "default");
  expect(json).not.toHaveProperty("content.0.content.0.attrs");
});

it("maps both associations of a cell boundary, the ends of a row, and ordinary text positions", () => {
  const { doc, editor, fragment, row } = setup();
  const beforeB = Y.createRelativePositionFromTypeIndex(row, 1);
  const afterA = Y.createRelativePositionFromTypeIndex(row, 1, -1);
  const beforeC = Y.createRelativePositionFromTypeIndex(row, 2);
  const afterC = Y.createRelativePositionFromTypeIndex(row, 3, -1);
  const start = Y.createRelativePositionFromTypeIndex(row, 0, -1);
  const end = Y.createRelativePositionFromTypeIndex(row, 3);
  reorder(row);
  const mapping = ySyncPluginKey.getState(editor.state)!.binding.mapping;
  const resolve = (relative: Y.RelativePosition) =>
    relativePositionToAbsolutePosition(doc, fragment, relative, mapping);
  expect([beforeB, afterA, beforeC, afterC, start, end].map(resolve)).toEqual([
    21, 21, 2, 14, 2, 30,
  ]);
  for (let pos = 0; pos <= editor.state.doc.content.size; pos++) {
    expect(
      resolve(absolutePositionToRelativePosition(pos, fragment, mapping)),
    ).toBe(pos);
  }
});

it("applies the editor's column insert and delete at their displayed positions and undoes each", () => {
  const { editor, row, cells } = setup();
  reorder(row);
  const undo = yUndoPluginKey.getState(editor.state)!.undoManager;
  undo.stopCapturing();
  editor.commands.setTextSelection(5);
  expect(editor.commands.addColumnBefore()).toBe(true);
  expect(values(editor)).toEqual(["", "Cccccccc", "Aaa", "Bbbbb"]);
  expect(editor.commands.undo()).toBe(true);
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  expect(row.toArray().every((cell, index) => cell === cells[index])).toBe(
    true,
  );
  undo.stopCapturing();
  editor.commands.setTextSelection(5);
  expect(editor.commands.deleteColumn()).toBe(true);
  expect(values(editor)).toEqual(["Aaa", "Bbbbb"]);
  expect(row.toArray()).toHaveLength(2);
  expect(row.get(0)).toBe(cells[0]);
  expect(row.get(1)).toBe(cells[1]);
  expect(editor.commands.undo()).toBe(true);
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
});

it("keeps cells selected when a remote reorder moves their columns", () => {
  const { doc, editor, row } = setup();
  const peerDoc = replica(doc);
  const cells = TableMap.get(editor.state.doc.firstChild!).map;
  editor.view.dispatch(
    editor.state.tr.setSelection(
      CellSelection.create(editor.state.doc, 1 + cells[0], 1 + cells[1]),
    ),
  );
  reorder(
    (peerDoc.getXmlFragment("default").get(0) as Y.XmlElement).get(
      0,
    ) as Y.XmlElement,
  );
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc));
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  expect(row.toArray()).toHaveLength(3);
  const selected: string[] = [];
  (editor.state.selection as CellSelection).forEachCell?.((cell) => {
    selected.push(cell.textContent);
  });
  expect(selected).toEqual(["Aaa", "Bbbbb"]);
});

it("saves columns that are set back to their stored order", () => {
  const { doc, editor, row } = setup();
  const original = editor.getJSON();
  reorder(row);
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  editor.commands.setContent(original);
  expect(values(editor)).toEqual(["Aaa", "Bbbbb", "Cccccccc"]);
  expect(values(mount(replica(doc)))).toEqual(["Aaa", "Bbbbb", "Cccccccc"]);
});

it("keeps a reordered cell's paragraph on its own text when blocks are pasted before it", () => {
  const { editor, row, cells, texts } = setup();
  reorder(row);
  const { paragraph } = editor.schema.nodes;
  const pasted = ["First", "Second"].map((text) =>
    paragraph.create(null, editor.schema.text(text)),
  );
  editor.view.dispatch(
    editor.state.tr.replace(4, 4, new Slice(Fragment.from(pasted), 1, 1)),
  );
  expect(values(editor)).toEqual(["FirstSecondCccccccc", "Aaa", "Bbbbb"]);
  const last = cells[2].get(1) as Y.XmlElement;
  expect(last.get(0)).toBe(texts[2]);
  expect(texts[2].toString()).toBe("SecondCccccccc");
});

it("keeps online and disconnected typing attached to the same cells in either delivery order", () => {
  const { doc, editor, row, cells, texts } = setup();
  const baseline = replica(doc);
  const before = Y.encodeStateVector(baseline);
  const peerDoc = replica(baseline);
  const peer = mount(peerDoc);
  for (const [pos, suffix] of [
    [28, "/C"],
    [16, "/B"],
    [7, "/A"],
  ] as const) {
    peer.commands.insertContentAt(pos, suffix);
  }
  reorder(row);
  editor.commands.insertContentAt(5, "!");
  expect(texts.map((text) => text.toString())).toEqual([
    "Aaa",
    "Bbbbb",
    "C!ccccccc",
  ]);
  expect(row.toArray().every((cell, index) => cell === cells[index])).toBe(
    true,
  );
  const local = Y.encodeStateAsUpdate(doc, before);
  const remote = Y.encodeStateAsUpdate(peerDoc, before);
  for (const sequence of [
    [local, remote],
    [remote, local],
  ]) {
    const merged = replica(baseline);
    const reader = mount(merged);
    sequence.forEach((update) => Y.applyUpdate(merged, update));
    expect(values(reader)).toEqual(["C!ccccccc/C", "Aaa/A", "Bbbbb/B"]);
    const reopened = mount(replica(merged));
    expect(values(reopened)).toEqual(values(reader));
  }
});

it("uses the saved order when rendering a historical Yjs update", async () => {
  const { editor, doc, row } = setup();
  const original = Y.encodeStateAsUpdateV2(doc);
  reorder(row);
  const moved = Y.encodeStateAsUpdateV2(doc);
  reorder(row, [2, 3, 1]);
  const binding = ySyncPluginKey.getState(editor.state)!.binding;
  binding.renderSnapshot(moved, original);
  await expect.poll(() => values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  binding.unrenderSnapshot();
  expect(values(editor)).toEqual(["Aaa", "Bbbbb", "Cccccccc"]);
});

it("omits collaboration keys from JSON and retains other stored table attributes", () => {
  const { doc, row } = setup();
  reorder(row);
  const copied = replica(doc);
  const table = copied.getXmlFragment("default").get(0) as Y.XmlElement;
  const copiedRow = table.get(0) as Y.XmlElement;
  const cell = copiedRow.get(2) as Y.XmlElement;
  table.setAttribute("otherTableAttribute", "table-value");
  copiedRow.setAttribute("otherRowAttribute", "row-value");
  cell.setAttribute("otherCellAttribute", "cell-value");
  const json = yDocToProsemirrorJSON(copied, "default");
  expect(json).toHaveProperty(
    "content.0.attrs.otherTableAttribute",
    "table-value",
  );
  expect(json).not.toHaveProperty("content.0.attrs.docmostTableColumns");
  const rowPath = "content.0.content.0";
  expect(json).toHaveProperty(rowPath + ".attrs", {
    otherRowAttribute: "row-value",
  });
  expect(json).toHaveProperty(
    rowPath + ".content.0.attrs.otherCellAttribute",
    "cell-value",
  );
  expect(json).not.toHaveProperty(rowPath + ".content.0.attrs.docmostColumnId");
});

function addRow(editor: Editor, labels: string[]) {
  editor.commands.setTextSelection(4);
  expect(editor.commands.addRowAfter()).toBe(true);
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell") positions.push(pos + 2);
  });
  for (let col = labels.length - 1; col >= 0; col--) {
    editor.commands.insertContentAt(positions[3 + col], labels[col]);
  }
}

it("reads only the cell spans browsers accept", () => {
  const { doc, row, cells } = setup();
  const attributes = () => {
    const json: any = yDocToProsemirrorJSON(doc, "default");
    return json.content[0].content[0].content.map(({ attrs }: any) => [
      attrs?.colspan,
      attrs?.rowspan,
    ]);
  };
  const [wide, broken, merged] = cells as Y.XmlElement<any>[];
  doc.transact(() => {
    wide.setAttribute("colspan", 1_000_000_000);
    broken.setAttribute("colspan", 0);
    broken.setAttribute("rowspan", "2 rows");
    merged.setAttribute("colspan", 2);
    merged.setAttribute("rowspan", 3);
  });
  expect(attributes()).toEqual([
    [undefined, 1],
    [undefined, undefined],
    [2, 3],
  ]);
  expect(
    mount(replica(doc)).state.doc.firstChild!.firstChild!.children.map(
      (cell) => cell.attrs.colspan,
    ),
  ).toEqual([1, 1, 2]);
  expect(row.length).toBe(3);
});

it.each([true, false])(
  "keeps a new row aligned when its editor has seen the reorder (%s)",
  (seen) => {
    const { doc, row } = setup();
    const before = replica(doc);
    const clock = Y.encodeStateVector(doc);
    reorder(row);
    const moved = Y.encodeStateAsUpdate(doc, clock);
    const peerDoc = replica(seen ? doc : before);
    const peer = mount(peerDoc);
    addRow(peer, seen ? ["C2", "A2", "B2"] : ["A2", "B2", "C2"]);
    const inserted = Y.encodeStateAsUpdate(peerDoc, clock);
    for (const sequence of [
      [moved, inserted],
      [inserted, moved],
    ]) {
      const merged = replica(before);
      sequence.forEach((update) => Y.applyUpdate(merged, update));
      const reader = mount(merged);
      expect(
        reader.state.doc
          .firstChild!.child(1)
          .children.map((cell) => cell.textContent),
      ).toEqual(["C2", "A2", "B2"]);
    }
  },
);

it("reprojects mounted rows when a late merged cell spans nonadjacent columns", () => {
  const { editor, doc, row } = setup();
  const before = Y.encodeStateVector(doc);
  const peerDoc = replica(doc);
  const peer = mount(peerDoc);
  addRow(peer, ["A2", "B2", "C2"]);
  const table = peer.state.doc.firstChild!;
  const grid = TableMap.get(table);
  const selection = CellSelection.create(
    peer.state.doc,
    1 + grid.positionAt(1, 1, table),
    1 + grid.positionAt(1, 2, table),
  );
  peer.view.dispatch(peer.state.tr.setSelection(selection));
  expect(peer.commands.mergeCells()).toBe(true);
  reorder(row);
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc, before));
  expect(values(editor)).toEqual(["Aaa", "Bbbbb", "Cccccccc"]);
  expect(editor.state.doc.firstChild!.child(1).child(1).attrs.colspan).toBe(2);

  const received = Y.encodeStateVector(peerDoc);
  const peerTable = peerDoc.getXmlFragment("default").get(0) as Y.XmlElement;
  peerTable.delete(1, 1);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc, received));
  expect(values(editor)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
});

it("keeps a local merge attached to its displayed cells across a reload", () => {
  const { editor, doc, row } = setup();
  addRow(editor, ["A2", "B2", "C2"]);
  reorder(row);
  const table = editor.state.doc.firstChild!;
  const grid = TableMap.get(table);
  const selection = CellSelection.create(
    editor.state.doc,
    1 + grid.positionAt(1, 0, table),
    1 + grid.positionAt(1, 1, table),
  );
  editor.view.dispatch(editor.state.tr.setSelection(selection));
  expect(editor.commands.mergeCells()).toBe(true);
  for (const view of [editor, mount(replica(doc))]) {
    expect(values(view)).toEqual(["Cccccccc", "Aaa", "Bbbbb"]);
    const merged = view.state.doc.firstChild!.child(1);
    expect(merged.children.map((cell) => cell.textContent)).toEqual([
      "C2A2",
      "B2",
    ]);
    expect(merged.firstChild!.attrs.colspan).toBe(2);
  }
});

it("keeps a native column drag, subsequent typing and carets in sync after a permutation", () => {
  const { editor, doc, row } = setup();
  addRow(editor, ["A2", "B2", "C2"]);
  reorder(row);
  const peerDoc = replica(doc);
  const peer = mount(peerDoc);
  editor.commands.setTextSelection(5);
  const header = editor.view.dom.querySelector("tr")!;
  Array.from(header.cells).forEach((cell, index) => {
    cell.getBoundingClientRect = () => new DOMRect(index * 100, 0, 100, 30);
  });
  const handle = getTableHandlePluginSpec(editor)!;
  expect(handle.startDragFromHandle("col", 50, 10)).toBe(true);
  handle.updateDragPosition(150, 10);
  handle.commitDrop();
  handle.endDrag();
  expect(editor.state.selection).toBeInstanceOf(CellSelection);
  Y.applyUpdate(
    peerDoc,
    Y.encodeStateAsUpdate(doc, Y.encodeStateVector(peerDoc)),
  );
  for (const view of [editor, peer]) {
    expect(values(view)).toEqual(["Aaa", "Cccccccc", "Bbbbb"]);
    expect(
      view.state.doc
        .firstChild!.child(1)
        .children.map((cell) => cell.textContent),
    ).toEqual(["A2", "C2", "B2"]);
  }
  peer.commands.setTextSelection(12);
  peer.commands.insertContent("!");
  const peerMapping = ySyncPluginKey.getState(peer.state)!.binding.mapping;
  const caret = absolutePositionToRelativePosition(
    peer.state.selection.head,
    peerDoc.getXmlFragment("default"),
    peerMapping,
  );
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc, Y.encodeStateVector(doc)));
  for (const view of [editor, peer, mount(replica(doc))]) {
    const binding = ySyncPluginKey.getState(view.state)!.binding;
    expect(values(view)).toEqual(["Aaa", "C!ccccccc", "Bbbbb"]);
    expect(
      relativePositionToAbsolutePosition(
        binding.doc,
        binding.type,
        caret,
        binding.mapping,
      ),
    ).toBe(13);
  }
});
