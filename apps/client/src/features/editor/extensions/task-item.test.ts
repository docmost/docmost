import { TaskItem } from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import { TaskList } from "@tiptap/extension-list";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";

const editors: Editor[] = [];

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const taskList = (...items: JSONContent[]): JSONContent => ({
  type: "taskList",
  content: items,
});

const taskItem = (text: string, ...nested: JSONContent[]): JSONContent => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [paragraph(text), ...nested],
});

function createEditor(...content: JSONContent[]) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: { type: "doc", content },
  });
  editors.push(editor);
  return editor;
}

const checkboxes = (editor: Editor) =>
  editor.view.dom.querySelectorAll<HTMLInputElement>(
    'li input[type="checkbox"]',
  );

function checkedTasks(editor: Editor): string[] {
  const checked: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "taskItem" && node.attrs.checked) {
      checked.push(node.firstChild!.textContent);
    }
  });
  return checked;
}

describe("TaskItem checkbox", () => {
  it("toggles when a browser extension tags the checkbox on mousedown", async () => {
    const editor = createEditor(taskList(taskItem("task")));
    const [checkbox] = checkboxes(editor);

    // password managers write a marker attribute onto form fields they see clicked
    checkbox.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    checkbox.setAttribute("data-extension-modified", "yes");
    await new Promise((resolve) => setTimeout(resolve, 0));
    checkbox.click();

    expect(checkedTasks(editor)).toEqual(["task"]);
  });

  it("toggles on a phone without focusing the editor", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 15) Mobile",
    );
    const editor = createEditor(
      paragraph("last edit"),
      taskList(taskItem("outer", taskList(taskItem("nested")))),
    );
    editor.commands.setTextSelection(2);
    const focus = vi.spyOn(editor.view.dom, "focus");

    checkboxes(editor)[1].click();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(checkedTasks(editor)).toEqual(["nested"]);
    expect(focus).not.toHaveBeenCalled();
  });
});
