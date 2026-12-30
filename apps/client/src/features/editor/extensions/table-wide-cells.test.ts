import {
  CustomTable,
  installTableColumnOrder,
  TableCell,
  TableHeader,
  TableRow,
} from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { StarterKit } from "@tiptap/starter-kit";
import { prosemirrorJSONToYXmlFragment } from "@tiptap/y-tiptap";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

const editors: Editor[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
});

const table = [
  CustomTable,
  TableRow,
  TableCell.extend({ content: "paragraph+" }),
  TableHeader.extend({ content: "paragraph+" }),
];

function mount(options: ConstructorParameters<typeof Editor>[0]) {
  const editor = new Editor(options);
  editors.push(editor);
  return editor;
}

// Opens a saved page the way the app does: its content arrives through Yjs.
function open(html: string) {
  const parsed = mount({ extensions: [StarterKit, ...table], content: html });
  const doc = new Y.Doc();
  installTableColumnOrder(doc);
  const saved = new Y.Doc();
  prosemirrorJSONToYXmlFragment(
    parsed.schema,
    parsed.getJSON(),
    saved.getXmlFragment("default"),
  );
  const editor = mount({
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      ...table,
      Collaboration.configure({ document: doc }),
    ],
  });
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(saved));
  return editor;
}

// Each row as its cells' text and size.
function grid(editor: Editor) {
  const { content }: JSONContent = editor.getJSON();
  const rows = content!.find((node) => node.type === "table")!.content!;
  return rows.map((row) =>
    (row.content ?? []).map((cell) => {
      const { colspan, rowspan, colwidth } = cell.attrs!;
      const text = cell.content?.[0]?.content?.[0]?.text ?? "";
      return `${text} ${colspan}x${rowspan}${colwidth ? ` ${colwidth}` : ""}`;
    }),
  );
}

describe("cells wider than their table", () => {
  it.each(["100%", "100", "1000", "100000000"])(
    "fits a title with a colspan of %s",
    (colspan) => {
      const editor = open(
        `<table><tr><th colspan="${colspan}">title</th></tr><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>`,
      );

      expect(grid(editor)).toEqual([
        ["title 2x1"],
        ["a 1x1", "b 1x1"],
        ["c 1x1", "d 1x1"],
      ]);
    },
  );

  it("fits a pasted title", () => {
    const editor = mount({ extensions: [StarterKit, ...table] });

    editor.commands.insertContent(
      '<table><tr><td colspan="100%">title</td></tr><tr><td>a</td><td>b</td></tr></table>',
    );

    expect(grid(editor)).toEqual([["title 2x1"], ["a 1x1", "b 1x1"]]);
  });

  it("fits cells beside and below a merged one, with their column widths", () => {
    const editor = open(
      `<table>
        <tr><td rowspan="3" colwidth="80">side</td><td colspan="50" rowspan="2" colwidth="100,120">title</td></tr>
        <tr></tr>
        <tr><td colspan="60">subtitle</td></tr>
        <tr><td>a</td><td>b</td><td>c</td></tr>
      </table>`,
    );

    expect(grid(editor)).toEqual([
      ["side 1x3 80", "title 2x2 100,120"],
      [],
      ["subtitle 2x1 100,120"],
      ["a 1x1 80", "b 1x1 100", "c 1x1 120"],
    ]);
  });

  it("keeps the width of the title", () => {
    const editor = open(
      '<table><tr><td colspan="4" colwidth="150,150,150,150">title</td></tr><tr><td>a</td><td>b</td></tr></table>',
    );

    expect(grid(editor)).toEqual([
      ["title 2x1 300,300"],
      ["a 1x1 300", "b 1x1 300"],
    ]);
  });

  it("keeps merged cells that every row reaches", () => {
    const editor = open(
      `<table>
        <tr><td colwidth="50">a</td><td colspan="2" colwidth="100,150">b</td></tr>
        <tr><td>c</td><td colspan="2">d</td></tr>
      </table>`,
    );

    expect(grid(editor)).toEqual([
      ["a 1x1 50", "b 2x1 100,150"],
      ["c 1x1 50", "d 2x1 100,150"],
    ]);
  });

  it("still fills a row that is too short", () => {
    const editor = open(
      "<table><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>d</td></tr></table>",
    );

    expect(grid(editor)).toEqual([
      ["a 1x1", "b 1x1", "c 1x1"],
      ["d 1x1", " 1x1", " 1x1"],
    ]);
  });
});
