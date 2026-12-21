import { Editor, findChildren, type JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { HtmlBlock, Tabs, Tab, TabPanel, TabLabel } from "@docmost/editor-ext";
import { afterEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/main.tsx";
import { handleFileDrop } from "@/features/editor/components/common/editor-paste-handler";
import { copyHtmlBlock } from "@/ee/html-block/services/html-block-service";
import {
  copyPastedHtmlBlocks,
  watchHtmlBlockInsertion,
} from "./copy-pasted-html-blocks";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

vi.mock("@/ee/html-block/services/html-block-service", () => ({
  copyHtmlBlock: vi.fn(),
}));

vi.mock("./html-block-access", () => ({ canEditHtmlBlocksNow: () => true }));

const PlainHtmlBlock = HtmlBlock.extend({
  addNodeView() {
    return null;
  },
});

let editor: Editor;

function createEditor(content: JSONContent[]) {
  editor = new Editor({
    extensions: [StarterKit, PlainHtmlBlock, Tabs, Tab, TabPanel, TabLabel],
    content: { type: "doc", content },
  });
  Object.assign(editor.storage, { pageId: "page-1" });
  return editor;
}

const block = (htmlBlockId: string): JSONContent => ({
  type: "htmlBlock",
  attrs: { htmlBlockId },
});

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

function htmlBlockIds() {
  const ids: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "htmlBlock") ids.push(node.attrs.htmlBlockId);
  });
  return ids;
}

function pasteAll() {
  const blocks = findChildren(
    editor.state.doc,
    (node) => node.type.name === "htmlBlock",
  );
  return copyPastedHtmlBlocks(
    editor,
    blocks.map(({ pos, node }) => ({
      pos,
      htmlBlockId: node.attrs.htmlBlockId,
    })),
    { pageId: "page-1" },
  );
}

afterEach(() => {
  editor?.destroy();
  queryClient.clear();
  vi.resetAllMocks();
});

describe("copyPastedHtmlBlocks", () => {
  it("makes an independent copy of every occurrence on any page", async () => {
    vi.mocked(copyHtmlBlock)
      .mockResolvedValueOnce({ id: "a" })
      .mockResolvedValueOnce({ id: "b" })
      .mockResolvedValueOnce({ id: "c" });
    createEditor([
      block("own"),
      block("foreign"),
      paragraph("x"),
      block("foreign"),
    ]);
    await pasteAll();
    expect(htmlBlockIds()).toEqual(["a", "b", "c"]);
    expect(copyHtmlBlock).toHaveBeenCalledTimes(3);
    expect(copyHtmlBlock).toHaveBeenCalledWith({
      htmlBlockId: "own",
      target: { pageId: "page-1" },
    });
  });

  it("undoes and redoes a same-page paste without linking the original", async () => {
    vi.mocked(copyHtmlBlock).mockResolvedValue({ id: "new" });
    createEditor([block("own"), { type: "paragraph" }]);
    watchHtmlBlockInsertion(editor, { pageId: "page-1" });
    editor.commands.insertContentAt(1, block("own"));
    await vi.waitFor(() => expect(htmlBlockIds()).toEqual(["own", "new"]));
    expect(editor.commands.undo()).toBe(true);
    expect(htmlBlockIds()).toEqual(["own"]);
    expect(editor.commands.redo()).toBe(true);
    expect(htmlBlockIds()).toEqual(["own", "new"]);
  });

  it("copies HTML in a duplicated tab and resets the copy's revision", async () => {
    vi.mocked(copyHtmlBlock).mockResolvedValue({ id: "new" });
    createEditor([
      {
        type: "tabs",
        content: [
          {
            type: "tab",
            attrs: { id: "tab-a" },
            content: [
              { type: "tabLabel" },
              {
                type: "tabPanel",
                content: [
                  {
                    type: "htmlBlock",
                    attrs: { htmlBlockId: "old", revision: 8 },
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
    watchHtmlBlockInsertion(editor, { pageId: "page-1" });
    editor.commands.duplicateTab(0, 0);
    await vi.waitFor(() => expect(htmlBlockIds()).toEqual(["old", "new"]));
    const nodes = findChildren(
      editor.state.doc,
      (n) => n.type.name === "htmlBlock",
    );
    expect(nodes.map(({ node }) => node.attrs.revision)).toEqual([8, 1]);
    expect(nodes[1].node.attrs.copyToken).toBeNull();
  });

  it("keeps a block that changed while its copy was being made", async () => {
    vi.mocked(copyHtmlBlock).mockImplementation(async () => {
      editor.commands.command(({ tr }) => {
        tr.setNodeMarkup(0, undefined, { htmlBlockId: "saved-meanwhile" });
        return true;
      });
      return { id: "copy" };
    });
    createEditor([block("foreign")]);

    await pasteAll();

    expect(htmlBlockIds()).toEqual(["saved-meanwhile"]);
  });

  it("follows only the pasted occurrence through edits during a copy", async () => {
    createEditor([block("foreign"), paragraph("x"), block("foreign")]);
    const insert = () =>
      editor.view.dispatch(editor.state.tr.insertText("y", 2));
    vi.mocked(copyHtmlBlock).mockImplementation(async () => {
      insert();
      return { id: "copy" };
    });

    await copyPastedHtmlBlocks(editor, [{ pos: 4, htmlBlockId: "foreign" }], {
      pageId: "page-1",
    });

    expect(htmlBlockIds()).toEqual(["foreign", "copy"]);
  });

  it("never applies a late copy to another target", async () => {
    createEditor([block("foreign")]);
    vi.mocked(copyHtmlBlock).mockImplementation(async () => {
      Object.assign(editor.storage, { pageId: "page-3" });
      return { id: "copy" };
    });

    await pasteAll();

    expect(htmlBlockIds()).toEqual(["foreign"]);
  });

  it("does not update an identical neighbor when the pasted block was deleted", async () => {
    createEditor([block("foreign"), block("foreign")]);
    vi.mocked(copyHtmlBlock).mockImplementation(async () => {
      editor.view.dispatch(editor.state.tr.delete(0, 1));
      return { id: "copy" };
    });

    await copyPastedHtmlBlocks(editor, [{ pos: 0, htmlBlockId: "foreign" }], {
      pageId: "page-1",
    });

    expect(htmlBlockIds()).toEqual(["foreign"]);
  });

  it("copies a block dropped from a different editor", async () => {
    createEditor([{ type: "paragraph" }]);
    vi.mocked(copyHtmlBlock).mockResolvedValue({ id: "copy" });
    editor.setOptions({
      editorProps: {
        handleDrop: (_view, event, _slice, moved) =>
          handleFileDrop(editor, event, moved, { pageId: "page-1" }),
      },
    });
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos: 1, inside: 0 });
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: {
        files: [],
        getData: (type: string) =>
          type === "text/html"
            ? '<div data-type="htmlBlock" data-html-block-id="foreign"></div>'
            : "",
      },
    });
    editor.view.dom.dispatchEvent(drop);
    await vi.waitFor(() => expect(htmlBlockIds()).toEqual(["copy"]));
    expect(copyHtmlBlock).toHaveBeenCalledTimes(1);
  });

  it("skips a block that is now past the end of the document", async () => {
    vi.mocked(copyHtmlBlock).mockImplementation(async () => {
      // an undo removed everything after the first block while the copy ran
      editor.commands.command(({ tr }) => {
        tr.delete(1, tr.doc.content.size);
        return true;
      });
      return { id: "copy" };
    });
    createEditor([block("foreign"), paragraph("x"), block("foreign")]);

    await expect(pasteAll()).resolves.toBeUndefined();

    expect(htmlBlockIds()).toEqual(["copy"]);
  });

  it("keeps the id swap out of the undo history", async () => {
    vi.mocked(copyHtmlBlock).mockResolvedValue({ id: "copy" });
    createEditor([block("foreign")]);
    const changes: Transaction[] = [];
    editor.on("transaction", ({ transaction }) => {
      if (transaction.docChanged) changes.push(transaction);
    });

    await pasteAll();

    expect(changes).toHaveLength(2);
    expect(changes.every((tr) => tr.getMeta("addToHistory") === false)).toBe(
      true,
    );
    editor.commands.undo();
    expect(htmlBlockIds()).toEqual(["copy"]);
  });

  it("keeps a failed paste retryable without editing the original", async () => {
    vi.mocked(copyHtmlBlock)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: "copied" });
    createEditor([block("own"), block("own")]);
    const retry = () =>
      copyPastedHtmlBlocks(editor, [{ pos: 1, htmlBlockId: "own" }], {
        pageId: "page-1",
      });
    await retry();
    expect(htmlBlockIds()).toEqual(["own", "own"]);
    expect(editor.state.doc.firstChild.attrs.copyToken).toBeNull();
    expect(editor.state.doc.child(1).attrs.copyToken).toBeTruthy();
    await retry();
    expect(htmlBlockIds()).toEqual(["own", "copied"]);
    expect(editor.state.doc.child(1).attrs.copyToken).toBeNull();
  });
});
