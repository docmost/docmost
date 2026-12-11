import { TaskItem } from "@docmost/editor-ext";
import { Editor } from "@tiptap/core";
import { TaskList } from "@tiptap/extension-list";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";

const editors: Editor[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  document.body.innerHTML = "";
});

function createEditor() {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: {
      type: "doc",
      content: [
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                { type: "paragraph", content: [{ type: "text", text: "task" }] },
              ],
            },
          ],
        },
      ],
    },
  });
  editors.push(editor);
  return editor;
}

const isChecked = (editor: Editor) =>
  editor.state.doc.firstChild?.firstChild?.attrs.checked;

describe("TaskItem checkbox", () => {
  it("toggles when a browser extension tags the checkbox on mousedown", async () => {
    const editor = createEditor();
    const checkbox = editor.view.dom.querySelector<HTMLInputElement>(
      'li input[type="checkbox"]',
    )!;

    // password managers write a marker attribute onto form fields they see clicked
    checkbox.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    checkbox.setAttribute("data-extension-modified", "yes");
    await new Promise((resolve) => setTimeout(resolve, 0));
    checkbox.click();

    expect(isChecked(editor)).toBe(true);
  });
});
