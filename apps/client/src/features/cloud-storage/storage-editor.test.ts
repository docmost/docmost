import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import {
  CloudFile,
  CloudFolder,
  IntegrationCard,
  IntegrationMention,
  htmlToMarkdown,
} from "@docmost/editor-ext";
import { afterEach, expect, it, vi } from "vitest";
import { convertStorageCard, replaceStorageSelection } from "./storage-editor";
import { storageApi } from "./storage-service";
vi.mock("./storage-service", async (importActual) => ({
  ...(await importActual<typeof import("./storage-service")>()),
  storageApi: { resolve: vi.fn() },
}));
vi.mock("@/i18n", () => ({ default: { t: (s: string) => s } }));
const item = {
  provider: "box",
  itemId: "123",
  name: "Reports",
  webUrl: "https://app.box.com/folder/123",
  kind: "folder",
} as const;
let editor: Editor;
function make(type: string) {
  editor = new Editor({
    extensions: [
      StarterKit.configure({ trailingNode: false }),
      CloudFile,
      CloudFolder,
      IntegrationMention,
      IntegrationCard,
    ],
    content: { type: "doc", content: [{ type, attrs: { provider: "box", url: item.webUrl } }] },
  });
  return editor;
}
afterEach(() => editor?.destroy());
it("inserts mixed file and folder selections as typed blocks, stripping fetched metadata", () => {
  make("cloudFile");
  const file = {
    ...item,
    kind: "file" as const,
    itemId: "88",
    name: "Plan.pdf",
    webUrl: "https://app.box.com/file/88",
    modifiedBy: "Viewer",
  };
  expect(replaceStorageSelection(editor, 0, "box", [file, item], "embed")).toBe(true);
  expect(editor.state.doc.child(0).attrs.items).toEqual([
    { itemId: "88", name: "Box file", webUrl: file.webUrl },
  ]);
  expect(editor.state.doc.child(1).attrs.name).toBe("Box folder");
  expect(editor.state.doc.child(1).type.name).toBe("cloudFolder");
});
it.each([
  { kind: "file", mode: "embed" },
  { kind: "folder", mode: "embed" },
  { kind: "file", mode: "mention" },
] as const)("exports a selected Dropbox $kind as $mode using only its ID", ({ kind, mode }) => {
  make("cloudFile");
  editor.commands.updateAttributes("cloudFile", { provider: "dropbox" });
  const entry = {
    provider: "dropbox",
    kind,
    itemId: "id:abc",
    name: "Budget.xlsx",
    webUrl: "https://www.dropbox.com/home/SecretPlans?preview=Budget.xlsx",
  } as const;
  expect(replaceStorageSelection(editor, 0, "dropbox", [entry], mode)).toBe(true);
  const canonical = "https://www.dropbox.com/home?docmost_item_id=id%3Aabc";
  const html = editor.getHTML();
  for (const serialized of [JSON.stringify(editor.getJSON()), html, htmlToMarkdown(html)]) {
    expect(serialized).toContain(canonical);
    expect(serialized).not.toMatch(/SecretPlans|Budget\.xlsx/);
  }
});
it("does not turn a legacy Dropbox path into an embed from the viewer's account", async () => {
  make("integrationCard");
  editor.commands.updateAttributes("integrationCard", {
    provider: "dropbox",
    url: "https://www.dropbox.com/home/Design?preview=Notes.pdf",
  });
  vi.mocked(storageApi.resolve).mockClear();
  expect(await convertStorageCard(editor, 0)).toBe(false);
  expect(storageApi.resolve).not.toHaveBeenCalled();
  expect(editor.state.doc.firstChild?.type.name).toBe("integrationCard");
});
it("drops the viewer's Dropbox mount path when resolving a pasted link", async () => {
  make("integrationCard");
  editor.commands.updateAttributes("integrationCard", {
    provider: "dropbox",
    url: "https://www.dropbox.com/scl/fi/key/Original",
  });
  vi.mocked(storageApi.resolve).mockResolvedValueOnce({
    provider: "dropbox",
    kind: "folder",
    itemId: "id:123",
    name: "Strategy",
    webUrl: "https://www.dropbox.com/home/Private/Strategy",
  });
  expect(await convertStorageCard(editor, 0)).toBe(true);
  expect(editor.state.doc.firstChild?.attrs.webUrl).toBe(
    "https://www.dropbox.com/home?docmost_item_id=id%3A123",
  );
});
it("creates real mentions for valid links and rejects mismatched provider URLs", () => {
  make("cloudFile");
  expect(
    replaceStorageSelection(editor, 0, "box", [{ ...item, webUrl: "https://example.org" }], "mention"),
  ).toBe(false);
  expect(replaceStorageSelection(editor, 0, "box", [item], "mention")).toBe(true);
  expect(editor.state.doc.firstChild?.firstChild?.type.name).toBe("integrationMention");
});
it("converts a pasted Box folder without saving the resolved provider name", async () => {
  make("integrationCard");
  vi.mocked(storageApi.resolve).mockResolvedValueOnce(item);
  expect(await convertStorageCard(editor, 0)).toBe(true);
  expect(editor.state.doc.firstChild?.toJSON()).toEqual({
    type: "cloudFolder",
    attrs: { provider: "box", itemId: "123", name: "Box folder", webUrl: item.webUrl, view: "list" },
  });
});
it("retains edits made while a pasted folder link is resolving", async () => {
  make("integrationCard");
  let finish!: (value: typeof item) => void;
  vi.mocked(storageApi.resolve).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const result = convertStorageCard(editor, 0);
  editor.commands.setContent("<p>Edited</p>");
  finish(item);
  expect(await result).toBe(false);
  expect(editor.getText()).toBe("Edited");
});
