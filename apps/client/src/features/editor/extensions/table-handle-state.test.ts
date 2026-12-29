import {
  getTableHandlePluginSpec,
  installTableColumnOrder,
  moveColumn,
  TableDndExtension,
  TableDndKey,
  TableHandleCommandsExtension,
} from "@docmost/editor-ext";
import { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { TableKit } from "@tiptap/extension-table";
import { StarterKit } from "@tiptap/starter-kit";
import { CellSelection } from "@tiptap/pm/tables";
import { yUndoPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { afterEach, describe, expect, it } from "vitest";

const editors: Editor[] = [];
const docs: Y.Doc[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  docs.splice(0).forEach((doc) => doc.destroy());
});

function mount() {
  const doc = new Y.Doc();
  installTableColumnOrder(doc);
  docs.push(doc);
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      TableKit,
      TableDndExtension,
      TableHandleCommandsExtension,
      Collaboration.configure({ document: doc }),
    ],
  });
  editors.push(editor);
  return { doc, editor };
}

const ROWS = [
  ["Station", "Owner", "Duty"],
  ["Dock", "Lee", "Check"],
  ["Gate", "Kim", "Watch"],
];

function table(rows: string[][]) {
  const html = rows.map(
    (row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`,
  );
  return `<table>${html.join("")}</table>`;
}

function setup(content = `<p>Top</p>${table(ROWS)}<p>End</p>`) {
  const mine = mount();
  const theirs = mount();
  mine.editor.commands.setContent(content);
  const sync = (from: Y.Doc, to: Y.Doc) => {
    const missing = Y.encodeStateAsUpdate(from, Y.encodeStateVector(to));
    Y.applyUpdate(to, missing, "remote");
  };
  return {
    editor: mine.editor,
    remote: (change: (editor: Editor) => void) => {
      sync(mine.doc, theirs.doc);
      change(theirs.editor);
      sync(theirs.doc, mine.doc);
    },
  };
}

function textPos(editor: Editor, text: string) {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === text) found = pos;
  });
  return found;
}

const caretAfter = (text: string) => (editor: Editor) =>
  editor.commands.setTextSelection(textPos(editor, text) + text.length);
const typeAfter = (text: string, added: string) => (editor: Editor) =>
  editor.commands.insertContentAt(textPos(editor, text) + text.length, added);

function selectCells(editor: Editor, from: string, to: string) {
  editor.commands.setCellSelection({
    anchorCell: textPos(editor, from) - 2,
    headCell: textPos(editor, to) - 2,
  });
}

function handles(editor: Editor) {
  const { hoveringCell, tableNode, tablePos, frozen } = TableDndKey.getState(
    editor.state,
  )!;
  if (!hoveringCell) return { cell: null, frozen };
  const { doc } = editor.state;
  const text = (pos: number) => doc.nodeAt(pos)?.textContent;
  return {
    cell: text(hoveringCell.cellPos),
    row: `${hoveringCell.rowIndex} ${text(hoveringCell.rowFirstCellPos)}`,
    column: `${hoveringCell.colIndex} ${text(hoveringCell.colFirstCellPos)}`,
    frozen,
    current: doc.nodeAt(tablePos!) === tableNode,
  };
}

const KIM = {
  cell: "Kim",
  row: "2 Gate",
  column: "1 Owner",
  frozen: false,
  current: true,
};

it("keeps the stored table up to date while its own cell is typed in", () => {
  const { editor } = setup();
  caretAfter("Owner")(editor);
  editor.commands.insertContent("ABC");
  expect(handles(editor)).toEqual({
    cell: "OwnerABC",
    row: "0 Station",
    column: "1 OwnerABC",
    frozen: false,
    current: true,
  });
});

it("keeps the stored table up to date after an undo", () => {
  const { editor } = setup();
  caretAfter("Kim")(editor);
  yUndoPluginKey.getState(editor.state)!.undoManager.stopCapturing();
  editor.commands.insertContent("ABC");
  editor.commands.undo();
  expect(handles(editor)).toEqual(KIM);
});

it.each([
  ["above the table", "Top", "abcdefgh"],
  ["above the table, with a new line", "Top", "<p>A new line</p>"],
  ["in an earlier cell", "Dock", "XYZ"],
])("stays on its cell when someone else types %s", (_, text, added) => {
  const { editor, remote } = setup();
  caretAfter("Kim")(editor);
  caretAfter("End")(editor);
  remote(typeAfter(text, added));
  expect(handles(editor)).toEqual(KIM);
});

it("stays on its cell when someone else edits the block around the table", () => {
  const { editor, remote } = setup(
    `<blockquote><p>Top</p>${table(ROWS)}</blockquote><p>End</p>`,
  );
  caretAfter("Kim")(editor);
  caretAfter("End")(editor);
  remote(typeAfter("Top", "XYZ"));
  expect(handles(editor)).toEqual(KIM);
});

it.each([
  ["adds a row above it", "Dock", "addRowAfter", "3 Gate", "1 Owner"],
  ["adds a column before it", "Station", "addColumnAfter", "2 Gate", "2 Owner"],
  ["deletes the row above it", "Dock", "deleteRow", "1 Gate", "1 Owner"],
] as const)(
  "stays on its cell when someone else %s",
  (_, at, command, row, column) => {
    const { editor, remote } = setup();
    caretAfter("Kim")(editor);
    remote((other) => {
      caretAfter(at)(other);
      other.commands[command]();
    });
    expect(handles(editor)).toEqual({ ...KIM, row, column });
  },
);

it.each([
  ["the row", "Dock", "Check", "deleteRow"],
  ["the column", "Station", "Gate", "deleteColumn"],
  ["the table", "Dock", "Check", "deleteTable"],
] as const)(
  "lets go when someone else deletes %s of an open menu",
  (_, from, to, command) => {
    const { editor, remote } = setup();
    caretAfter("Dock")(editor);
    selectCells(editor, from, to);
    editor.commands.freezeHandles();
    remote((other) => {
      caretAfter("Dock")(other);
      other.commands[command]();
    });
    expect(handles(editor)).toEqual({ cell: null, frozen: false });
  },
);

function pointAtKimWithTheCaretInStation(editor: Editor) {
  caretAfter("Kim")(editor);
  editor.commands.freezeHandles();
  caretAfter("Station")(editor);
  editor.view.dispatch(editor.state.tr.setMeta(TableDndKey, { frozen: false }));
}

it("stays under the pointer when the caret is in another cell", () => {
  const { editor, remote } = setup();
  pointAtKimWithTheCaretInStation(editor);
  remote(typeAfter("Top", "XYZ"));
  expect(handles(editor)).toEqual(KIM);
});

it("stays on a row that is dropped back in place", () => {
  const { editor } = setup();
  pointAtKimWithTheCaretInStation(editor);
  const drag = getTableHandlePluginSpec(editor)!;
  expect(drag.startDragFromHandle("row", 0, 0)).toBe(true);
  drag.commitDrop();
  drag.endDrag();
  expect(handles(editor)).toEqual(KIM);
});

it("lets go of a cell that falls out of the table's grid", () => {
  const { editor } = setup();
  caretAfter("Kim")(editor);
  const { tr } = editor.state;
  editor.view.dispatch(
    tr.setNodeAttribute(textPos(editor, "Kim") - 2, "colspan", 0),
  );
  expect(handles(editor)).toEqual({ cell: null, frozen: false });
});

describe("a new table, where every row shares the same cell nodes", () => {
  function setupNewTable() {
    const { editor, remote } = setup("<p>Top</p><p>End</p>");
    caretAfter("Top")(editor);
    editor.commands.insertTable({ rows: 4, cols: 2, withHeaderRow: false });
    const cells: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell") cells.push(pos);
    });
    return { editor, remote, cells };
  }

  it.each([
    ["another row", 0],
    ["the same cell", 4],
  ])("stays on its row when someone else types in %s", (_, typedIn) => {
    const { editor, remote, cells } = setupNewTable();
    editor.commands.setTextSelection(cells[4] + 2);
    remote((other) =>
      other.commands.insertContentAt(cells[typedIn] + 2, "Typed"),
    );
    expect(TableDndKey.getState(editor.state)!.hoveringCell).toMatchObject({
      rowIndex: 2,
      colIndex: 0,
    });
  });

  it("keeps one row selected when someone else types in it", () => {
    const { editor, remote, cells } = setupNewTable();
    editor.commands.setCellSelection({
      anchorCell: cells[4],
      headCell: cells[5],
    });
    remote((other) => other.commands.insertContentAt(cells[4] + 2, "Typed"));
    expect(selectedCells(editor)).toEqual(["Typed", ""]);
  });
});

it("goes along when an undo moves the caret to another cell", () => {
  const { editor } = setup();
  yUndoPluginKey.getState(editor.state)!.undoManager.stopCapturing();
  caretAfter("Kim")(editor);
  editor.commands.insertContent("ABC");
  caretAfter("Station")(editor);
  editor.commands.undo();
  expect(handles(editor)).toEqual(KIM);
});

function selectedCells(editor: Editor) {
  const { selection } = editor.state;
  const cells: string[] = [];
  if (selection instanceof CellSelection) {
    selection.forEachCell((cell) => cells.push(cell.textContent));
  }
  return cells;
}

it.each([
  ["above the table", "Top"],
  ["below the table", "End"],
  ["in the same table", "Dock"],
])("keeps the selected cells when someone else types %s", (_, text) => {
  const { editor, remote } = setup();
  selectCells(editor, "Owner", "Kim");
  remote(typeAfter(text, "XYZ"));
  expect(selectedCells(editor)).toEqual(["Owner", "Lee", "Kim"]);
});

it.each([
  ["adds a row above it", "Dock", "addRowAfter", ["Gate", "Kim", "Watch"]],
  ["adds a column", "Gate", "addColumnAfter", ["Gate", "", "Kim", "Watch"]],
] as const)(
  "keeps a selected row when someone else %s",
  (_, at, command, cells) => {
    const { editor, remote } = setup();
    selectCells(editor, "Gate", "Watch");
    remote((other) => {
      caretAfter(at)(other);
      other.commands[command]();
    });
    expect(selectedCells(editor)).toEqual(cells);
  },
);

it.each([
  ["adds a row", "Lee", "addRowAfter", ["Owner", "Lee", "", "Kim"]],
  ["deletes a row", "Lee", "deleteRow", ["Owner", "Kim"]],
  ["adds a column", "Dock", "addColumnAfter", ["Owner", "Lee", "Kim"]],
  ["changes the headers", "Dock", "toggleHeaderRow", ["Owner", "Lee", "Kim"]],
] as const)(
  "keeps a selected column when someone else %s",
  (_, at, command, cells) => {
    const { editor, remote } = setup();
    selectCells(editor, "Kim", "Owner");
    remote((other) => {
      caretAfter(at)(other);
      other.commands[command]();
    });
    expect(selectedCells(editor)).toEqual(cells);
  },
);

it("never widens a selected column", () => {
  const { editor, remote } = setup(
    table([
      ["A", "B", "C", "D"],
      ["", "", "", ""],
    ]),
  );
  const $cell = editor.state.doc.resolve(textPos(editor, "C") - 2);
  editor.view.dispatch(
    editor.state.tr.setSelection(CellSelection.colSelection($cell)),
  );
  remote((other) => {
    caretAfter("A")(other);
    const { tr, selection } = other.state;
    moveColumn({
      tr,
      originIndex: 0,
      targetIndex: 1,
      select: true,
      pos: selection.from,
    });
    other.view.dispatch(tr);
    caretAfter("B")(other);
    other.commands.deleteColumn();
  });
  editor.commands.deleteColumn();
  expect(editor.state.doc.firstChild!.firstChild!.childCount).toBe(2);
});

it("moves the caret back to the typing that an undo removes", () => {
  const { editor } = setup();
  yUndoPluginKey.getState(editor.state)!.undoManager.stopCapturing();
  caretAfter("Top")(editor);
  editor.commands.insertContent("ABC");
  selectCells(editor, "Owner", "Kim");
  editor.commands.undo();
  expect(editor.state.selection.$head.parent.textContent).toBe("Top");
});
