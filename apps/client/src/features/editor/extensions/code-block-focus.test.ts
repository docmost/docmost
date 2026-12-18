import { CustomCodeBlock } from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { createLowlight } from "lowlight";
import { afterEach, describe, expect, it } from "vitest";

const text = (value: string) => [{ type: "text", text: value }];
const paragraph = (value: string): JSONContent => ({
  type: "paragraph",
  content: text(value),
});
const codeBlock = (value: string): JSONContent => ({
  type: "codeBlock",
  attrs: { language: null },
  content: text(value),
});

const editors: Editor[] = [];

function createEditor(content: JSONContent[]) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [
      StarterKit.configure({ codeBlock: false, trailingNode: false }),
      CustomCodeBlock.extend({ addNodeView: null }).configure({
        lowlight: createLowlight(),
      }),
    ],
    content: { type: "doc", content },
  });
  editors.push(editor);
  return editor;
}

function caretAtEnd(editor: Editor, value: string) {
  let end = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.textContent === value) {
      end = pos + node.nodeSize - 1;
    }
  });
  editor.commands.setTextSelection(end);
}

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
});

describe("code block focus", () => {
  it("marks only the code block holding the cursor, and none while viewing", () => {
    const editor = createEditor([
      codeBlock("first"),
      codeBlock("second"),
      paragraph("after"),
    ]);
    const marked = () =>
      [...editor.view.dom.querySelectorAll("pre")].map((element) =>
        element.classList.contains("has-focus"),
      );

    caretAtEnd(editor, "second");
    expect(marked()).toEqual([false, true]);

    caretAtEnd(editor, "first");
    expect(marked()).toEqual([true, false]);

    caretAtEnd(editor, "after");
    expect(marked()).toEqual([false, false]);

    caretAtEnd(editor, "first");
    editor.setEditable(false);
    expect(marked()).toEqual([false, false]);
  });
});
