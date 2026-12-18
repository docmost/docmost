import {
  Callout,
  CustomCodeBlock,
  Details,
  DetailsContent,
  DetailsSummary,
} from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { StarterKit } from "@tiptap/starter-kit";
import { createLowlight } from "lowlight";
import { afterEach, describe, expect, it, vi } from "vitest";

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
const callout = (...content: JSONContent[]): JSONContent => ({
  type: "callout",
  content,
});
const toggle = (summary: string, ...content: JSONContent[]): JSONContent => ({
  type: "details",
  attrs: { open: true },
  content: [
    { type: "detailsSummary", content: text(summary) },
    { type: "detailsContent", content },
  ],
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
      Callout.extend({ addNodeView: null }),
      Details,
      DetailsSummary,
      DetailsContent,
    ],
    content: { type: "doc", content },
  });
  editors.push(editor);
  // jsdom has no layout: a caret is on the first/last line when no "\n" is before/after it.
  vi.spyOn(editor.view, "endOfTextblock").mockImplementation((dir) => {
    const { $head } = editor.state.selection;
    const value = $head.parent.textContent;
    const offset = $head.parentOffset;
    if (dir === "up") return !value.slice(0, offset).includes("\n");
    if (dir === "down") return !value.slice(offset).includes("\n");
    if (dir === "left" || dir === "backward") return offset === 0;
    return offset === $head.parent.content.size;
  });
  return editor;
}

const keyCodes = { ArrowUp: 38, ArrowDown: 40 };

// false when the editor handled the key, true when it is left to the browser
function press(editor: Editor, key: keyof typeof keyCodes): boolean {
  return editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      keyCode: keyCodes[key],
      bubbles: true,
      cancelable: true,
    }),
  );
}

function placeCaret(editor: Editor, textValue: string, offset: number) {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === textValue) found = pos;
  });
  if (found < 0) throw new Error(`no text "${textValue}"`);
  editor.commands.setTextSelection(found + offset);
}

function caret(editor: Editor): string {
  const { selection } = editor.state;
  const { $head } = selection;
  if (selection instanceof GapCursor) {
    const before = $head.nodeBefore?.type.name ?? "start";
    const after = $head.nodeAfter?.type.name ?? "end";
    return `gap in ${$head.parent.type.name}: ${before} | ${after}`;
  }
  return `text "${$head.parent.textContent}" in ${$head.parent.type.name} at ${$head.parentOffset}`;
}

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("code block arrow keys next to a toggle", () => {
  it("stops at the gap before a toggle that follows a top-level code block", () => {
    const editor = createEditor([
      codeBlock("abc"),
      toggle("Next", paragraph("body")),
    ]);
    placeCaret(editor, "abc", 3);

    expect(press(editor, "ArrowDown")).toBe(false);

    expect(caret(editor)).toBe("gap in doc: codeBlock | details");
  });

  it("stops at the gap after a toggle that precedes a top-level code block", () => {
    const editor = createEditor([
      toggle("Prev", paragraph("body")),
      codeBlock("abc"),
    ]);
    placeCaret(editor, "abc", 0);

    expect(press(editor, "ArrowUp")).toBe(false);

    expect(caret(editor)).toBe("gap in doc: details | codeBlock");
  });

  it("stops at the gap before a toggle inside a callout", () => {
    const editor = createEditor([
      callout(codeBlock("abc"), toggle("Next", paragraph("body"))),
    ]);
    placeCaret(editor, "abc", 3);

    press(editor, "ArrowDown");

    expect(caret(editor)).toBe("gap in callout: codeBlock | details");
  });

  it("moves into the next toggle's title instead of a gap inside a toggle body", () => {
    const editor = createEditor([
      toggle("Outer", codeBlock("abc"), toggle("Inner", paragraph("deep"))),
      paragraph("after"),
    ]);
    placeCaret(editor, "abc", 3);

    expect(press(editor, "ArrowDown")).toBe(false);

    expect(editor.state.selection).not.toBeInstanceOf(GapCursor);
    expect(caret(editor)).toBe('text "Inner" in detailsSummary at 0');
  });

  it("leaves ArrowUp to the browser instead of a gap inside a toggle body", () => {
    const editor = createEditor([
      toggle("Outer", toggle("Inner", paragraph("deep")), codeBlock("abc")),
      paragraph("after"),
    ]);
    placeCaret(editor, "abc", 0);

    const leftToBrowser = press(editor, "ArrowUp");

    expect(editor.state.selection).not.toBeInstanceOf(GapCursor);
    expect(caret(editor)).toBe('text "abc" in codeBlock at 0');
    expect(leftToBrowser).toBe(true);
  });
});
