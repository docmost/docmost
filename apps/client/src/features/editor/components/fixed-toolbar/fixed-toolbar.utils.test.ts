import { Indent } from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { NodeSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mainExtensions } from "@/features/editor/extensions/extensions";
import {
  canInsertAtSelection,
  decreaseIndent,
  increaseIndent,
} from "./fixed-toolbar.utils";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const listItem = (text: string, ...nested: JSONContent[]): JSONContent => ({
  type: "listItem",
  content: [paragraph(text), ...nested],
});
const taskItem = (text: string, ...nested: JSONContent[]): JSONContent => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [paragraph(text), ...nested],
});
const bulletList = (...items: JSONContent[]): JSONContent => ({
  type: "bulletList",
  content: items,
});
const taskList = (...items: JSONContent[]): JSONContent => ({
  type: "taskList",
  content: items,
});

// Item texts with their nesting: ["A", ["B"]] is B nested under A.
function outline(list: JSONContent): unknown[] {
  return list.content.flatMap((item) => {
    const [first, ...nested] = item.content;
    return [first.content[0].text, ...nested.map(outline)];
  });
}

let editor: Editor;

function editWith(list: JSONContent, cursorText: string) {
  editor = new Editor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Indent,
    ],
    content: { type: "doc", content: [list] },
  });
  let cursor = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.text === cursorText) cursor = pos + 1;
  });
  editor.commands.setTextSelection(cursor);
}

const firstBlock = () => editor.getJSON().content[0];

afterEach(() => editor?.destroy());

describe("increaseIndent", () => {
  it("nests a list item under the one before it", () => {
    editWith(bulletList(listItem("A"), listItem("B")), "B");
    increaseIndent(editor);
    expect(outline(firstBlock())).toEqual(["A", ["B"]]);
  });

  it("nests the task item the cursor is in, not the list item around it", () => {
    editWith(
      bulletList(
        listItem("X"),
        listItem("Y", taskList(taskItem("T1"), taskItem("T2"))),
      ),
      "T2",
    );
    increaseIndent(editor);
    expect(outline(firstBlock())).toEqual(["X", "Y", ["T1", ["T2"]]]);
  });

  it("indents a paragraph outside lists", () => {
    editWith(paragraph("Text"), "Text");
    increaseIndent(editor);
    expect(firstBlock().attrs.indent).toBe(1);
  });

  it("checks without changing the document when given a dry-run chain", () => {
    editWith(bulletList(listItem("A"), listItem("B")), "A");
    expect(increaseIndent(editor, editor.can().chain())).toBe(false);
    editor.destroy();
    editWith(bulletList(listItem("A"), listItem("B")), "B");
    expect(increaseIndent(editor, editor.can().chain())).toBe(true);
    expect(outline(firstBlock())).toEqual(["A", "B"]);
  });
});

describe("decreaseIndent", () => {
  it("moves a nested list item one level up", () => {
    editWith(bulletList(listItem("A", bulletList(listItem("B")))), "B");
    decreaseIndent(editor);
    expect(outline(firstBlock())).toEqual(["A", "B"]);
  });

  it("moves the task item the cursor is in, not the list item around it", () => {
    editWith(
      bulletList(listItem("Y", taskList(taskItem("T1", taskList(taskItem("T2")))))),
      "T2",
    );
    decreaseIndent(editor);
    expect(outline(firstBlock())).toEqual(["Y", ["T1", "T2"]]);
  });
});

describe("canInsertAtSelection", () => {
  const cell = (...content: JSONContent[]): JSONContent => ({
    type: "tableCell",
    content,
  });
  const table = (...cells: JSONContent[]): JSONContent => ({
    type: "table",
    content: [{ type: "tableRow", content: cells }],
  });
  const image: JSONContent = { type: "image", attrs: { src: "/a.png" } };

  function editAt(content: JSONContent[], cursorText: string) {
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: mainExtensions,
      content: { type: "doc", content },
    });
    let cursor = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.text === cursorText) cursor = pos + 1;
    });
    editor.commands.setTextSelection(cursor);
  }

  function selectImage(content: JSONContent[]) {
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: mainExtensions,
      content: { type: "doc", content },
    });
    let imagePos = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "image") imagePos = pos;
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(
        NodeSelection.create(editor.state.doc, imagePos),
      ),
    );
  }

  const fits = (typeName: string) =>
    canInsertAtSelection(editor.state, typeName);

  it("allows blocks and inline nodes in a paragraph", () => {
    editAt([paragraph("Text")], "Text");
    expect(fits("table")).toBe(true);
    expect(fits("status")).toBe(true);
  });

  it("keeps blocks a table cell can't hold out of it, instead of splitting the table", () => {
    editAt([table(cell(paragraph("Cell")))], "Cell");
    expect(fits("table")).toBe(false);
    expect(fits("columns")).toBe(false);
    expect(fits("pdf")).toBe(false);
    expect(fits("image")).toBe(true);
    expect(fits("callout")).toBe(true);
    expect(fits("status")).toBe(true);
  });

  it("allows nothing inside a code block", () => {
    editAt([{ type: "codeBlock", content: [{ type: "text", text: "Code" }] }], "Code");
    expect(fits("table")).toBe(false);
    expect(fits("status")).toBe(false);
  });

  it("allows only inline nodes in a toggle title", () => {
    editAt(
      [
        {
          type: "details",
          content: [
            { type: "detailsSummary", content: [{ type: "text", text: "Title" }] },
            { type: "detailsContent", content: [paragraph("Body")] },
          ],
        },
      ],
      "Title",
    );
    expect(fits("status")).toBe(true);
    expect(fits("table")).toBe(false);
  });

  it("allows blocks inside callouts and list items", () => {
    editAt([{ type: "callout", content: [paragraph("Note")] }], "Note");
    expect(fits("table")).toBe(true);
    editor.destroy();
    editAt([bulletList(listItem("Item"))], "Item");
    expect(fits("table")).toBe(true);
  });

  it("checks a selected block against the place it would be replaced in", () => {
    selectImage([paragraph("Before"), image]);
    expect(fits("table")).toBe(true);
    expect(fits("status")).toBe(false);
    editor.destroy();
    selectImage([table(cell(paragraph("Before"), image))]);
    expect(fits("table")).toBe(false);
    expect(fits("video")).toBe(true);
  });

  it("rejects node types the editor doesn't have", () => {
    editAt([paragraph("Text")], "Text");
    expect(fits("unknownNode")).toBe(false);
  });
});
