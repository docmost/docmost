import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Details, DetailsContent, DetailsSummary, SectionAnchor, UniqueID } from "@docmost/editor-ext";
import {
  blockAt,
  changeBlockType,
  deleteBlock,
  duplicateBlock,
  insertBelow,
  moveBlock,
  moveBlockTo,
  selectBlockText,
} from "./block-actions";

let editor: Editor;
afterEach(() => editor.destroy());

function setup(content: string) {
  editor = new Editor({
    extensions: [
      StarterKit.configure({ trailingNode: false }), TaskList, TaskItem, Details, DetailsSummary, DetailsContent, SectionAnchor,
      UniqueID.configure({ types: ["paragraph", "heading"] }),
    ],
    content,
  });
  return editor;
}

function block(text: string, type = "paragraph") {
  let pos = -1;
  editor.state.doc.descendants((node, at) => {
    if (node.type.name === type && node.textContent === text) pos = at;
  });
  return blockAt(editor, pos)!;
}

const lines = () => editor.getJSON().content!.map((node) => node.type);
const list = "<ol><li>One</li><li><strong>Two</strong></li><li>Three</li></ol>";

describe("editor block actions", () => {
  it("moves only the target and keeps its anchor, including on undo", () => {
    setup('<p>A</p><p data-id="stay">B</p><p>C</p>');
    expect(moveBlock(editor, block("A"), -1)).toBe(false);
    expect(moveBlock(editor, block("C"), 1)).toBe(false);
    expect(moveBlock(editor, block("B"), -1)).toBe(true);
    expect(editor.state.doc.textContent).toBe("BAC");
    expect(block("B").node.attrs.id).toBe("stay");
    editor.commands.undo();
    expect(editor.state.doc.textContent).toBe("ABC");
    expect(moveBlock(editor, block("B"), 1)).toBe(true);
    expect(editor.state.doc.textContent).toBe("ACB");
  });

  it("duplicates nested text and marks with independent anchors", () => {
    setup('<blockquote><p data-id="original"><strong>One</strong></p></blockquote>');
    duplicateBlock(editor, block("One", "blockquote"));
    const { firstChild, lastChild } = editor.state.doc;
    expect(firstChild!.firstChild!.attrs.id).toBe("original");
    expect(lastChild!.firstChild!.attrs.id).toBeTruthy();
    expect(lastChild!.firstChild!.attrs.id).not.toBe("original");
    expect(lastChild!.firstChild!.firstChild!.marks[0].type.name).toBe("bold");
  });

  it("turns one numbered item into a heading without changing its neighbors", () => {
    setup(list);
    changeBlockType(editor, block("Two", "listItem"), "heading", 2);
    expect(lines()).toEqual(["orderedList", "heading", "orderedList"]);
    expect(editor.state.doc.child(1).attrs.level).toBe(2);
    expect(editor.state.doc.child(1).firstChild!.marks[0].type.name).toBe("bold");
    expect(editor.state.doc.textContent).toBe("OneTwoThree");
    editor.state.doc.check();
  });

  it("converts text to a task, then a toggle and back without losing text", () => {
    setup("<p>Hello</p>");
    changeBlockType(editor, block("Hello"), "taskList");
    expect(lines()).toEqual(["taskList"]);
    changeBlockType(editor, block("Hello", "taskItem"), "details");
    expect(lines()).toEqual(["details"]);
    changeBlockType(editor, block("Hello", "details"), "paragraph");
    expect(lines()).toEqual(["paragraph"]);
    expect(editor.state.doc.textContent).toBe("Hello");
    editor.state.doc.check();
  });

  it("inserts below the chosen line and selects the new line", () => {
    setup("<p>Before</p><p>After</p>");
    const range = insertBelow(editor, block("Before"));
    expect(editor.state.doc.childCount).toBe(3);
    expect(editor.state.selection.from).toBe(range!.from);
    expect(editor.state.selection.$from.parent.textContent).toBe("");
    expect(editor.state.doc.child(2).textContent).toBe("After");
  });

  it("deletes the last list item without leaving a phantom item", () => {
    setup("<p>Before</p><ul><li>Gone</li></ul>");
    deleteBlock(editor, block("Gone", "listItem"));
    expect(lines()).toEqual(["paragraph"]);
    deleteBlock(editor, block("Before"));
    expect(editor.isEmpty).toBe(true);
    editor.state.doc.check();
  });

  it("targets the block for Ask AI regardless of where the caret was", () => {
    setup("<p>First</p><p>Second</p>");
    selectBlockText(editor, block("Second"));
    const { doc, selection } = editor.state;
    expect(doc.textBetween(selection.from, selection.to)).toBe("Second");
  });

  it("keeps hard breaks in code and refuses to discard inline anchors", () => {
    setup('<p>A<br>B</p><p>C<span data-type="section-anchor" data-id="keep"></span></p>');
    expect(changeBlockType(editor, block("AB"), "codeBlock")).toBe(true);
    expect(editor.state.doc.firstChild!.textContent).toBe("A\nB");
    expect(changeBlockType(editor, block("C"), "codeBlock")).toBe(false);
    expect(editor.state.doc.lastChild!.lastChild!.attrs.id).toBe("keep");
    editor.state.doc.check();
  });

  it("selects only an atom when it has no editable text", () => {
    setup("<p>First</p><hr><p>Last</p>");
    expect(selectBlockText(editor, block("", "horizontalRule"))).toBe(true);
    expect(editor.state.selection.content().content.firstChild?.type.name).toBe("horizontalRule");
  });

  it("moves an item across multiple siblings without moving it out of its list", () => {
    setup(list + "<p>After</p>");
    expect(moveBlockTo(editor, block("One", "listItem"), block("After").pos)).toBe(false);
    expect(moveBlockTo(editor, block("Three", "listItem"), block("One", "listItem").pos)).toBe(true);
    expect(editor.state.doc.textContent).toBe("ThreeOneTwoAfter");
    editor.state.doc.check();
  });

  it("ignores a stale target and a switch to read-only", () => {
    setup("<p>First</p><p>Second</p>");
    const first = block("First");
    editor.commands.insertContentAt(0, "<p>New</p>");
    deleteBlock(editor, first);
    const second = block("Second");
    editor.setEditable(false);
    duplicateBlock(editor, second);
    expect(editor.state.doc.textContent).toBe("NewFirstSecond");
  });
});
