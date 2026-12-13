import { IntegrationCard, IntegrationMention, LinkCard, LinkMention } from "@docmost/editor-ext";
import { Editor, type JSONContent } from "@tiptap/core";
import TiptapLink from "@tiptap/extension-link";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { storageApi } from "@/features/cloud-storage/storage-service";
import {
  convertIntegrationDisplay,
  convertLinkPreviewToIntegration,
  convertLinkToIntegration,
  getIntegrationCardAvailability,
  getSelectedIntegrationDisplay,
} from "./integration-display";

const url = "https://github.com/docmost/docmost/pull/2475";
const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks && { marks }),
});
const paragraph = (...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  ...(content.length && { content }),
});
const card = (): JSONContent => ({
  type: "integrationCard",
  attrs: { url, provider: "github" },
});
const mention = (): JSONContent => ({
  type: "integrationMention",
  attrs: { url, provider: "github" },
});

const IntegrationAwareLink = TiptapLink.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      integrationProvider: { default: null },
    };
  },
});

let activeEditor: Editor;
afterEach(() => {
  activeEditor?.destroy();
  vi.restoreAllMocks();
});

function createEditor(...content: JSONContent[]) {
  activeEditor = new Editor({
    extensions: [
      StarterKit.configure({ link: false }),
      IntegrationAwareLink,
      IntegrationCard,
      IntegrationMention,
      LinkCard,
      LinkMention,
    ],
    content: { type: "doc", content },
  });
  return activeEditor;
}

describe("Dropbox link conversion", () => {
  const path = "https://www.dropbox.com/home/Private";
  const reference = "https://www.dropbox.com/home?docmost_item_id=id%3Afolder";
  const folder = {
    provider: "dropbox", kind: "folder", itemId: "id:folder",
    name: "Private", webUrl: path,
  } as const;

  it("pins an existing text link to the author's folder when converted to a card", async () => {
    const editor = createEditor(paragraph(text(path, [{ type: "link", attrs: { href: path } }])));
    vi.spyOn(storageApi, "resolve").mockResolvedValue(folder);
    const source = { kind: "link", from: 1, to: 1 + path.length, provider: "dropbox", url: path } as const;
    expect(await convertLinkToIntegration(editor, source, "card")).toBe(true);
    expect(editor.state.doc.firstChild?.attrs).toEqual({ provider: "dropbox", url: reference });
  });

  it("pins a refreshed link preview without persisting its original path", async () => {
    const editor = createEditor({ type: "linkCard", attrs: { url: path } });
    vi.spyOn(storageApi, "resolve").mockResolvedValue(folder);
    expect(await convertLinkPreviewToIntegration(editor, 0, "dropbox")).toBe(true);
    expect(editor.state.doc.firstChild?.attrs).toEqual({ provider: "dropbox", url: reference });
  });

  it("keeps a link preview if the author cannot resolve it", async () => {
    const editor = createEditor({ type: "linkCard", attrs: { url: path } });
    vi.spyOn(storageApi, "resolve").mockRejectedValue(new Error("Unavailable"));
    expect(await convertLinkPreviewToIntegration(editor, 0, "dropbox")).toBe(false);
    expect(editor.state.doc.firstChild?.type.name).toBe("linkCard");
  });

  it("does not replace edits made during resolution", async () => {
    const editor = createEditor({ type: "linkCard", attrs: { url: path } });
    vi.spyOn(storageApi, "resolve").mockResolvedValue(folder);
    const converting = convertLinkPreviewToIntegration(editor, 0, "dropbox");
    editor.commands.setContent("<p>Replaced</p>");
    expect(await converting).toBe(false);
    expect(editor.getText()).toBe("Replaced");
  });
});

describe("convertLinkPreviewToIntegration", () => {
  it.each(["linkCard", "linkMention"])("converts %s without persisting fetched metadata", async (type) => {
    const url = "https://app.box.com/notes/123";
    const original = { type, attrs: { url, title: "Old title", description: "Old description", icon: "https://example.com/icon.png" } };
    const editor = createEditor(type === "linkMention" ? paragraph(original) : original);
    const pos = type === "linkMention" ? 1 : 0;
    editor.commands.setNodeSelection(pos);

    expect(await convertLinkPreviewToIntegration(editor, pos, "box")).toBe(true);
    const node = editor.state.doc.nodeAt(pos)!;
    expect(node.type.name).toBe(type === "linkMention" ? "integrationMention" : "integrationCard");
    expect(node.attrs).toEqual({ url, provider: "box" });
    expect(getSelectedIntegrationDisplay(editor)?.source.pos).toBe(pos);
  });

  it("does not convert a node in a read-only editor", async () => {
    const editor = createEditor(paragraph({ type: "linkMention", attrs: { url } }));
    editor.setEditable(false);
    expect(await convertLinkPreviewToIntegration(editor, 1, "box")).toBe(false);
    expect(editor.state.doc.nodeAt(1)?.type.name).toBe("linkMention");
  });
});

describe("convertIntegrationDisplay", () => {
  it("turns a card into an inline mention without losing its source", () => {
    const editor = createEditor(card());

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 0 }, "mention"),
    ).toBe(true);
    expect(editor.getJSON()).toEqual({
      type: "doc",
      content: [paragraph(mention(), text(" "))],
    });
  });

  it("turns a card into a normal linked URL", () => {
    const editor = createEditor(card());

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 0 }, "url"),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]).toMatchObject(
      paragraph(
        text(url, [
          {
            type: "link",
            attrs: { href: url, integrationProvider: "github" },
          },
        ]),
      ),
    );
  });

  it("keeps the paragraphs around a card apart when it becomes a mention", () => {
    const editor = createEditor(
      paragraph(text("Intro")),
      card(),
      paragraph(text("Outro")),
    );

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 7 }, "mention"),
    ).toBe(true);
    expect(editor.getJSON().content).toEqual([
      paragraph(text("Intro")),
      paragraph(mention(), text(" ")),
      paragraph(text("Outro")),
    ]);
  });

  it("turns a standalone mention back into a card and ignores surrounding whitespace", () => {
    const editor = createEditor(paragraph(text(" "), mention(), text("  ")));

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 2 }, "card"),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]).toEqual(card());
  });

  it("splits inline prose around a mention converted to a card", () => {
    const editor = createEditor(
      paragraph(text("Review "), mention(), text(" before release.")),
    );

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 8 }, "card"),
    ).toBe(true);
    expect(editor.getJSON()).toEqual({
      type: "doc",
      content: [
        paragraph(text("Review")),
        card(),
        paragraph(text("before release.")),
      ],
    });
  });

  it("turns a mention inside prose into a URL without disturbing the sentence", () => {
    const editor = createEditor(
      paragraph(text("Review "), mention(), text(" before release.")),
    );

    expect(
      convertIntegrationDisplay(editor, { kind: "node", pos: 8 }, "url"),
    ).toBe(true);
    expect(editor.getText()).toBe(`Review ${url} before release.`);
    expect(editor.getJSON().content?.[0]?.content?.[1]).toMatchObject(
      text(url, [
        {
          type: "link",
          attrs: { href: url, integrationProvider: "github" },
        },
      ]),
    );
  });

  it("turns an existing linked URL into a mention in place", async () => {
    const from = 8;
    const editor = createEditor(
      paragraph(
        text("Review "),
        text(url, [{ type: "link", attrs: { href: url } }]),
        text(" before release."),
      ),
    );

    expect(
      await convertLinkToIntegration(
        editor,
        { kind: "link", from, to: from + url.length, url, provider: "github" },
        "mention",
      ),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]?.content?.[1]).toEqual(mention());
    expect(editor.getText()).toBe(`Review ${url} before release.`);
  });

  it("converts an entire link when inline formatting splits it into text nodes", async () => {
    const splitAt = 19;
    const editor = createEditor(
      paragraph(
        text(url.slice(0, splitAt), [{ type: "link", attrs: { href: url } }]),
        text(url.slice(splitAt), [
          { type: "link", attrs: { href: url } },
          { type: "bold" },
        ]),
      ),
    );

    expect(
      await convertLinkToIntegration(
        editor,
        {
          kind: "link",
          from: 1,
          to: 1 + url.length,
          url,
          provider: "github",
        },
        "mention",
      ),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]?.content).toEqual([mention()]);
  });

  it("turns a standalone linked URL into a card", async () => {
    const editor = createEditor(
      paragraph(text(url, [{ type: "link", attrs: { href: url } }]), text(" ")),
    );

    expect(
      await convertLinkToIntegration(
        editor,
        { kind: "link", from: 1, to: 1 + url.length, url, provider: "github" },
        "card",
      ),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]).toEqual(card());
  });

  it("splits a paragraph around a linked URL converted to a card", async () => {
    const before = "Review ";
    const after = " before release.";
    const editor = createEditor(
      paragraph(
        text(before),
        text(url, [{ type: "link", attrs: { href: url } }]),
        text(after),
      ),
    );
    const from = 1 + before.length;

    expect(
      await convertLinkToIntegration(
        editor,
        { kind: "link", from, to: from + url.length, url, provider: "github" },
        "card",
      ),
    ).toBe(true);
    expect(editor.getJSON()).toEqual({
      type: "doc",
      content: [
        paragraph(text("Review")),
        card(),
        paragraph(text("before release.")),
      ],
    });
  });

  it("reports whether an inline source can safely become a card", () => {
    const editor = createEditor(
      paragraph(text("Review "), mention()),
      paragraph(mention()),
    );

    expect(
      getIntegrationCardAvailability(editor, { kind: "node", pos: 8 }),
    ).toEqual({ canUseCard: true });
    expect(
      getIntegrationCardAvailability(editor, { kind: "node", pos: 11 }),
    ).toEqual({ canUseCard: true });
  });

  it("distinguishes unsupported containers from inline prose", () => {
    const editor = createEditor({
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [paragraph(mention())],
        },
      ],
    });

    expect(
      getIntegrationCardAvailability(editor, { kind: "node", pos: 3 }),
    ).toEqual({ canUseCard: false });
  });

  it("resolves the selected rich integration to its current display", () => {
    const editor = createEditor(card(), paragraph(mention()));

    editor.commands.setNodeSelection(0);
    expect(getSelectedIntegrationDisplay(editor)).toEqual({
      current: "card",
      source: { kind: "node", pos: 0 },
      url,
    });

    editor.commands.setNodeSelection(2);
    expect(getSelectedIntegrationDisplay(editor)).toEqual({
      current: "mention",
      source: { kind: "node", pos: 2 },
      url,
    });
  });
});
