import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mainExtensions } from "@/features/editor/extensions/extensions";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

let editor: Editor;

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

// Block types from the document root down to the text the cursor is in.
function pathTo(text: string): string[] {
  let path: string[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.text !== text) return;
    const $pos = editor.state.doc.resolve(pos);
    path = Array.from({ length: $pos.depth }, (_, i) => $pos.node(i + 1).type.name);
  });
  return path;
}

afterEach(() => editor?.destroy());

describe("toggleTransclusionSource", () => {
  it("wraps the current block in a synced block", () => {
    editAt([paragraph("Text")], "Text");
    expect(editor.commands.toggleTransclusionSource()).toBe(true);
    expect(pathTo("Text")).toEqual(["transclusionSource", "paragraph"]);
  });

  it("refuses where a synced block can't go, instead of adding a quote around it", () => {
    editAt(
      [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell", content: [paragraph("Cell")] }],
            },
          ],
        },
      ],
      "Cell",
    );
    const before = editor.getJSON();
    expect(editor.can().toggleTransclusionSource()).toBe(false);
    expect(editor.commands.toggleTransclusionSource()).toBe(false);
    expect(editor.getJSON()).toEqual(before);
  });
});
