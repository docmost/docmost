import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { TableKit } from "@tiptap/extension-table";
import { Column, Columns } from "@docmost/editor-ext";
import { blockAt, moveBlock } from "../components/block-handle/block-actions";
import { MoveBlockShortcut } from "./move-block-shortcut";

let editor: Editor;
afterEach(() => editor.destroy());

function setup(content: string | JSONContent) {
  editor = new Editor({
    extensions: [
      StarterKit.configure({ trailingNode: false }),
      Columns,
      Column,
      TableKit.configure({ table: { resizable: false } }),
      MoveBlockShortcut,
    ],
    content,
  });
}

const paragraph = (value: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text: value }],
});
const doc = (...content: JSONContent[]): JSONContent => ({
  type: "doc",
  content,
});

// Puts the caret `offset` characters into the first text matching `text`.
function caretIn(text: string, offset = 0) {
  let pos = -1;
  editor.state.doc.descendants((node, at) => {
    if (pos < 0 && node.isText && node.text === text) pos = at + offset;
  });
  editor.commands.setTextSelection(pos);
}

// A real keydown: the keyboardShortcut command replays the handler's steps in its own
// transaction and maps the old selection over the one the handler set.
const press = (key: "Up" | "Down") => {
  const event = new KeyboardEvent("keydown", {
    key: `Arrow${key}`,
    altKey: true,
  });
  editor.view.someProp("handleKeyDown", (handle) => handle(editor.view, event));
};
const text = () => editor.state.doc.textContent;
const caretText = () => {
  const { $from } = editor.state.selection;
  return $from.parent.textContent.slice(0, $from.parentOffset);
};

describe("Alt+Arrow block moves", () => {
  it("moves the current block and keeps the caret where it was in it", () => {
    setup("<p>A</p><p>Bee</p><p>C</p>");
    caretIn("Bee", 2);
    press("Up");
    expect(text()).toBe("BeeAC");
    expect(caretText()).toBe("Be");
    press("Down");
    press("Down");
    expect(text()).toBe("ACBee");
    expect(caretText()).toBe("Be");
  });

  it("moves a list item with its sub-list but never out of its list", () => {
    setup(
      "<p>Before</p><ul><li><p>One</p></li><li><p>Two</p><ul><li><p>Sub</p></li></ul></li></ul>",
    );
    caretIn("Two");
    press("Up");
    expect(text()).toBe("BeforeTwoSubOne");
    press("Up");
    expect(text()).toBe("BeforeTwoSubOne");
    caretIn("Sub");
    press("Down");
    expect(text()).toBe("BeforeTwoSubOne");
    editor.state.doc.check();
  });

  it("moves a quote whose only line holds the caret", () => {
    setup("<p>A</p><blockquote><p>Quote</p></blockquote>");
    caretIn("Quote");
    press("Up");
    expect(editor.getJSON().content!.map((node) => node.type)).toEqual([
      "blockquote",
      "paragraph",
    ]);
  });

  it("keeps a gap cursor at its place in the moved block", () => {
    setup("<p>A</p><blockquote><hr><p>x</p></blockquote>");
    // Before the rule, at the start of the quote.
    editor.view.dispatch(
      editor.state.tr.setSelection(new GapCursor(editor.state.doc.resolve(4))),
    );
    press("Up");
    expect(editor.getJSON().content!.map((node) => node.type)).toEqual([
      "blockquote",
      "paragraph",
    ]);
    const { selection } = editor.state;
    expect(selection).toBeInstanceOf(GapCursor);
    expect(selection.from).toBe(1);
  });

  it("moves a selected block node and keeps it selected", () => {
    setup("<p>A</p><hr><p>C</p>");
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 3)),
    );
    press("Up");
    expect(editor.getJSON().content!.map((node) => node.type)).toEqual([
      "horizontalRule",
      "paragraph",
      "paragraph",
    ]);
    const { selection } = editor.state;
    expect(selection).toBeInstanceOf(NodeSelection);
    expect((selection as NodeSelection).node.type.name).toBe("horizontalRule");
  });

  it("undoes a move in one step", () => {
    setup("<p>A</p><p>B</p><p>C</p>");
    caretIn("C");
    press("Up");
    expect(text()).toBe("ACB");
    editor.commands.undo();
    expect(text()).toBe("ABC");
  });

  it("moves a code block", () => {
    setup("<p>A</p><pre><code>code</code></pre>");
    caretIn("code", 2);
    press("Up");
    expect(editor.getJSON().content!.map((node) => node.type)).toEqual([
      "codeBlock",
      "paragraph",
    ]);
    expect(caretText()).toBe("co");
  });

  it("moves a whole quote from its first line", () => {
    setup("<p>A</p><blockquote><p>One</p><p>Two</p></blockquote>");
    caretIn("One");
    press("Up");
    expect(editor.getJSON().content!.map((node) => node.type)).toEqual([
      "blockquote",
      "paragraph",
    ]);
    expect(text()).toBe("OneTwoA");
  });

  it("never moves a column out of its place", () => {
    setup(
      doc(paragraph("Before"), {
        type: "columns",
        content: [
          { type: "column", content: [paragraph("Left")] },
          { type: "column", content: [paragraph("Right")] },
        ],
      }),
    );
    caretIn("Right");
    press("Up");
    expect(text()).toBe("BeforeLeftRight");
    caretIn("Left");
    press("Up");
    expect(text()).toBe("BeforeLeftRight");
    press("Down");
    expect(text()).toBe("BeforeLeftRight");
  });

  it("never moves a table from one of its cells", () => {
    setup(
      "<p>Before</p><table><tr><td><p>Cell</p></td><td><p>Next</p></td></tr></table><p>After</p>",
    );
    caretIn("Cell");
    press("Up");
    expect(text()).toBe("BeforeCellNextAfter");
    press("Down");
    expect(text()).toBe("BeforeCellNextAfter");
  });

  it("leaves a selection across blocks alone", () => {
    setup("<p>A</p><p>B</p><p>C</p>");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, 4, 7),
      ),
    );
    press("Up");
    expect(text()).toBe("ABC");
  });

  it("leaves a read-only page alone", () => {
    setup("<p>A</p><p>B</p><p>C</p>");
    caretIn("B");
    editor.setEditable(false);
    press("Up");
    expect(text()).toBe("ABC");
  });
});

describe("block menu moves", () => {
  it("put the caret at the moved block's start when it was elsewhere", () => {
    setup("<p>A</p><p>Bee</p><p>C</p>");
    caretIn("C", 1);
    let pos = -1;
    editor.state.doc.forEach((node, offset) => {
      if (node.textContent === "Bee") pos = offset;
    });
    expect(moveBlock(editor, blockAt(editor, pos)!, -1)).toBe(true);
    expect(text()).toBe("BeeAC");
    const { $from } = editor.state.selection;
    expect($from.parent.textContent).toBe("Bee");
    expect($from.parentOffset).toBe(0);
  });
});
