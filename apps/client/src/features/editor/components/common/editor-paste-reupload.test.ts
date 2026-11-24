import { Editor, Node, findChildren, type JSONContent } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { CellSelection } from "@tiptap/pm/tables";
import {
  Drawio,
  Excalidraw,
  UniqueID,
  type UploadTarget,
} from "@docmost/editor-ext";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TiptapDocument } from "@/features/editor/extensions/document";
import type { IAttachment } from "@/features/attachments/types/attachment.types";
import {
  getAttachmentInfo,
  uploadFile,
} from "@/features/page/services/page-service.ts";
import { handlePaste } from "./editor-paste-handler";
import { DiagramClipboard } from "@/features/editor/extensions/diagram-clipboard";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

vi.mock("@/features/page/services/page-service.ts", () => ({
  getAttachmentInfo: vi.fn(),
  uploadFile: vi.fn(),
}));

const SOURCE_ID = "019a1f00-0000-7000-8000-0000000000aa";
const COPY_ID = "019a1f00-0000-7000-8000-0000000000bb";
const imageHtml = (fileName = "photo.png") =>
  `<img src="/api/files/${SOURCE_ID}/${encodeURIComponent(fileName)}" data-attachment-id="${SOURCE_ID}">`;
const diagramHtml = (type: string, fileName: string, prefix = "/api/files") =>
  `<div data-type="${type}" data-attachment-id="${SOURCE_ID}" data-src="${prefix}/${SOURCE_ID}/${encodeURIComponent(fileName)}"></div>`;

const Image = Node.create({
  name: "image",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      attachmentId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-attachment-id"),
      },
    };
  },
  parseHTML() {
    return [{ tag: "img[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", HTMLAttributes];
  },
});

const Footnotes = Node.create({
  name: "footnotes",
  group: "",
  content: "footnote*",
  renderHTML() {
    return ["ol", 0];
  },
});

const Footnote = Node.create({
  name: "footnote",
  content: "paragraph+",
  renderHTML() {
    return ["li", 0];
  },
});

let editor: Editor;

function createEditor(content: JSONContent[], target: UploadTarget) {
  editor = new Editor({
    extensions: [
      TiptapDocument,
      TableKit,
      StarterKit.configure({ document: false }),
      Footnotes,
      Footnote,
      Image,
      Drawio,
      Excalidraw,
      UniqueID.configure({ types: ["drawio", "excalidraw"] }),
      DiagramClipboard,
    ],
    content: { type: "doc", content },
    editorProps: {
      handlePaste: (_view, event) => handlePaste(editor, event, target),
    },
  });
  Object.assign(editor.storage, target);
  return editor;
}

function pasteHtml(html: string) {
  const event = {
    clipboardData: {
      getData: (type: string) => (type === "text/html" ? html : ""),
      files: [],
    },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
  editor.view.pasteHTML(html, event);
}

function diagramNodes() {
  return findChildren(
    editor.state.doc,
    (node) => node.type.name === "drawio" || node.type.name === "excalidraw",
  ).map(({ node }) => node);
}

function clipboardEvent(kind: string, data: Map<string, string>) {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files: [],
      clearData: () => data.clear(),
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) || "",
    },
  });
  editor.view.dom.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

function imageAttachmentIds() {
  const ids: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "image") ids.push(node.attrs.attachmentId);
  });
  return ids;
}

const paragraph = (text?: string): JSONContent => ({
  type: "paragraph",
  ...(text && { content: [{ type: "text", text }] }),
});

describe("pasted file re-upload", () => {
  beforeEach(() => {
    vi.mocked(uploadFile).mockImplementation(
      async (file) =>
        ({
          id: COPY_ID,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
        }) as IAttachment,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(["png"], { type: "image/png" }),
      })),
    );
  });

  afterEach(() => {
    editor?.destroy();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each(["photo.png", "diagram.drawio.svg"])(
    "copies %s as an ordinary image at the end of a template",
    async (fileName) => {
      vi.mocked(getAttachmentInfo).mockResolvedValue({
        fileName,
        pageId: "page-1",
        templateId: null,
        diagramType: null,
      } as IAttachment);
      const target = { templateId: "tpl-1" };
      createEditor([paragraph("Intro"), paragraph()], target);
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);

      pasteHtml(imageHtml(fileName));

      await vi.waitFor(() => expect(imageAttachmentIds()).toEqual([COPY_ID]));
      expect(uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({ name: fileName }),
        target,
      );
    },
  );

  it.each([
    ["drawio", "/api/files", "drawio"],
    ["excalidraw", "/api/files", "excalidraw"],
    ["drawio", "/files", null],
  ] as const)(
    "copies repeated %s diagrams from %s once with stored type %s",
    async (type, prefix, diagramType) => {
      const fileName = `Café #1.${type}.SVG`;
      const encoded = encodeURIComponent(fileName);
      vi.mocked(getAttachmentInfo).mockResolvedValue({
        fileName,
        pageId: "page-1",
        diagramType,
      } as IAttachment);
      const target = { pageId: "page-2" };
      createEditor([paragraph()], target);
      pasteHtml(diagramHtml(type, fileName, prefix).repeat(2));

      await vi.waitFor(() =>
        expect(editor.state.doc.firstChild.attrs).toMatchObject({
          attachmentId: COPY_ID,
          src: `/api/files/${COPY_ID}/${encoded}`,
          title: fileName,
          draftId: expect.any(String),
        }),
      );
      const copies = diagramNodes();
      expect(copies).toHaveLength(2);
      expect(new Set(copies.map((node) => node.attrs.draftId)).size).toBe(2);
      expect(copies.every((node) => node.attrs.attachmentId === COPY_ID)).toBe(
        true,
      );
      expect(uploadFile).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: fileName }),
        target,
        { type },
      );
    },
  );

  it("keeps each draft when a delayed reupload finishes after the blocks move", async () => {
    const fileName = "diagram.drawio.svg";
    let resolveSource: (source: IAttachment) => void;
    vi.mocked(getAttachmentInfo).mockReturnValue(
      new Promise((resolve) => {
        resolveSource = resolve;
      }),
    );
    createEditor(
      [
        paragraph(),
        {
          type: "drawio",
          attrs: { draftId: firstDraft, attachmentId: SOURCE_ID },
        },
      ],
      { pageId: "target" },
    );
    editor.commands.setTextSelection(1);

    pasteHtml(diagramHtml("drawio", fileName).repeat(2));
    const ids = diagramNodes().map((node) => node.attrs.draftId);
    expect(new Set(ids).size).toBe(3);
    editor.commands.insertContentAt(0, paragraph("New paragraph"));
    resolveSource({
      fileName,
      pageId: "source",
      diagramType: "drawio",
    } as IAttachment);

    await vi.waitFor(() =>
      expect(diagramNodes().map((node) => node.attrs.attachmentId)).toEqual([
        COPY_ID,
        COPY_ID,
        SOURCE_ID,
      ]),
    );
    expect(diagramNodes().map((node) => node.attrs.draftId)).toEqual(ids);
  });

  it("gives every selected table cell its own diagram draft during a cross-page paste", async () => {
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      fileName: "diagram.drawio.svg",
      pageId: "source",
    } as IAttachment);
    const cell = { type: "tableCell", content: [paragraph()] };
    createEditor(
      [
        {
          type: "table",
          content: [{ type: "tableRow", content: [cell, cell] }],
        },
      ],
      { pageId: "target" },
    );
    const positions = findChildren(
      editor.state.doc,
      (node) => node.type.name === "tableCell",
    );
    editor.view.dispatch(
      editor.state.tr.setSelection(
        CellSelection.create(
          editor.state.doc,
          positions[0].pos,
          positions[1].pos,
        ),
      ),
    );
    pasteHtml(diagramHtml("drawio", "diagram.drawio.svg"));

    const ids = diagramNodes().map((node) => node.attrs.draftId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    await vi.waitFor(() =>
      expect(diagramNodes().map((node) => node.attrs.attachmentId)).toEqual([
        COPY_ID,
        COPY_ID,
      ]),
    );
    expect(diagramNodes().map((node) => node.attrs.draftId)).toEqual(ids);
  });

  it("copies a diagram's PNG preview as an ordinary file", async () => {
    const fileName = "preview.png";
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      fileName,
      pageId: "page-1",
      diagramType: null,
    } as IAttachment);
    const target = { pageId: "page-2" };
    createEditor([paragraph()], target);
    pasteHtml(diagramHtml("drawio", fileName));

    await vi.waitFor(() =>
      expect(editor.state.doc.firstChild.attrs).toMatchObject({
        attachmentId: COPY_ID,
        src: `/api/files/${COPY_ID}/${fileName}`,
        title: fileName,
        draftId: expect.any(String),
      }),
    );
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(
      expect.any(File),
      target,
    );
  });

  it.each([
    ["image", "drawio", "image"],
    ["drawio", "image", "drawio"],
    ["drawio", "excalidraw", "drawio"],
  ])("uses one ordinary copy for %s, %s and %s", async (...types) => {
    const fileName = "Network #1.svg";
    const encoded = encodeURIComponent(fileName);
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      fileName,
      pageId: "page-1",
      diagramType: "drawio",
    } as IAttachment);
    const target = { pageId: "page-2" };
    createEditor([paragraph()], target);
    pasteHtml(
      types
        .map((type) =>
          type === "image" ? imageHtml(fileName) : diagramHtml(type, fileName),
        )
        .join(""),
    );

    await vi.waitFor(() => {
      expect(editor.getJSON().content.slice(0, types.length)).toMatchObject(
        types.map((type) => ({
          type,
          attrs: {
            attachmentId: COPY_ID,
            src: `/api/files/${COPY_ID}/${encoded}`,
            ...(type !== "image" && {
              title: fileName,
              draftId: expect.any(String),
            }),
          },
        })),
      );
    });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: fileName }),
      target,
    );
  });

  it("copies a template image pasted between paragraphs of a page", async () => {
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      fileName: "photo.png",
      pageId: null,
      templateId: "tpl-1",
    } as any);
    createEditor([paragraph("Intro"), paragraph(), paragraph("Outro")], {
      pageId: "page-2",
    });
    editor.commands.setTextSelection(8);

    pasteHtml(imageHtml());

    await vi.waitFor(() => expect(imageAttachmentIds()).toEqual([COPY_ID]));
    expect(uploadFile).toHaveBeenCalledWith(expect.any(File), {
      pageId: "page-2",
    });
  });

  it("keeps a file pasted back into the template that owns it", async () => {
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      pageId: null,
      templateId: "tpl-1",
    } as any);
    createEditor([paragraph("Intro"), paragraph()], { templateId: "tpl-1" });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    pasteHtml(imageHtml());

    await vi.waitFor(() => expect(getAttachmentInfo).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uploadFile).not.toHaveBeenCalled();
    expect(imageAttachmentIds()).toEqual([SOURCE_ID]);
  });
});

const sourceTarget = { pageId: "source" };
const firstDraft = "019a1f00-0000-7000-8000-0000000000cc";
const secondDraft = "019a1f00-0000-7000-8000-0000000000dd";

function cutDiagrams(type: string) {
  createEditor(
    [
      {
        type: "blockquote",
        content: [
          { type, attrs: { draftId: firstDraft } },
          { type, attrs: { draftId: secondDraft, attachmentId: SOURCE_ID } },
        ],
      },
      paragraph("End"),
    ],
    sourceTarget,
  );
  editor.commands.setNodeSelection(0);
  const data = new Map<string, string>();
  clipboardEvent("cut", data);
  expect(diagramNodes()).toHaveLength(0);
  expect(data.get("text/html")).toContain(SOURCE_ID);
  for (const serialized of data.values()) {
    expect(serialized).not.toContain(firstDraft);
    expect(serialized).not.toContain(secondDraft);
  }
  return data;
}

function pasteAtEnd(data: Map<string, string>) {
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  clipboardEvent("paste", data);
}

describe("diagram clipboard drafts", () => {
  afterEach(() => {
    editor?.destroy();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it.each(["drawio", "excalidraw"])(
    "moves the two private %s drafts once across a same-page editor remount",
    (type) => {
      const data = cutDiagrams(type);
      editor.destroy();
      createEditor([paragraph("End")], sourceTarget);

      pasteAtEnd(data);
      const moved = diagramNodes();
      expect(moved.map((node) => node.attrs.draftId)).toEqual([
        firstDraft,
        secondDraft,
      ]);
      expect(moved[1].attrs.attachmentId).toBe(SOURCE_ID);

      pasteAtEnd(data);
      const ids = diagramNodes().map((node) => node.attrs.draftId);
      expect(ids).toHaveLength(4);
      expect(new Set(ids).size).toBe(4);
    },
  );

  it("keeps the matching cut draft when a table paste drops a column of identical attachments", () => {
    const thirdDraft = "019a1f00-0000-7000-8000-0000000000ee";
    const row = (draftIds: (string | null)[]) => ({
      type: "tableRow",
      content: draftIds.map((draftId) => ({
        type: "tableCell",
        content: [
          draftId
            ? { type: "drawio", attrs: { draftId, attachmentId: SOURCE_ID } }
            : paragraph(),
        ],
      })),
    });
    createEditor(
      [
        {
          type: "table",
          content: [row([firstDraft, secondDraft]), row([thirdDraft, null])],
        },
      ],
      sourceTarget,
    );
    editor.commands.setNodeSelection(0);
    const data = new Map<string, string>();
    clipboardEvent("cut", data);
    editor.destroy();

    createEditor(
      [{ type: "table", content: [row([null]), row([null])] }],
      sourceTarget,
    );
    const cells = findChildren(
      editor.state.doc,
      (node) => node.type.name === "tableCell",
    );
    editor.view.dispatch(
      editor.state.tr.setSelection(
        CellSelection.create(editor.state.doc, cells[0].pos, cells[1].pos),
      ),
    );
    clipboardEvent("paste", data);

    expect(diagramNodes().map((node) => node.attrs.draftId)).toEqual([
      firstDraft,
      thirdDraft,
    ]);
  });

  it.each(["drawio", "excalidraw"])(
    "isolates a %s pasted after undoing its cut",
    (type) => {
      const data = cutDiagrams(type);
      expect(editor.commands.undo()).toBe(true);
      pasteAtEnd(data);

      const ids = diagramNodes().map((node) => node.attrs.draftId);
      expect(ids.slice(0, 2)).toEqual([firstDraft, secondDraft]);
      expect(new Set(ids).size).toBe(4);
    },
  );

  it.each([{ templateId: "source" }, { pageId: "different" }])(
    "isolates a cut pasted into another owner %o",
    (target) => {
      const data = cutDiagrams("drawio");
      editor.destroy();
      createEditor([paragraph("End")], target);
      pasteAtEnd(data);

      const ids = diagramNodes().map((node) => node.attrs.draftId);
      expect(new Set([firstDraft, secondDraft, ...ids]).size).toBe(4);
    },
  );

  it.each([true, false])("honors ProseMirror's drag move flag (%s)", (move) => {
    createEditor(
      [
        {
          type: "drawio",
          attrs: { draftId: firstDraft, attachmentId: SOURCE_ID },
        },
        paragraph("End"),
      ],
      sourceTarget,
    );
    editor.commands.setNodeSelection(0);
    const view = editor.view;
    view.dragging = { slice: view.state.selection.content(), move: true };
    vi.spyOn(view, "posAtCoords").mockReturnValue({
      pos: view.state.doc.content.size,
      inside: -1,
    });
    const event = new MouseEvent("drop", {
      bubbles: true,
      cancelable: true,
      ctrlKey: !move,
      altKey: !move,
    });
    Object.defineProperty(event, "dataTransfer", {
      value: { files: [], effectAllowed: "copyMove" },
    });
    view.dom.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    const nodes = diagramNodes();
    expect(nodes).toHaveLength(move ? 1 : 2);
    expect(nodes[0].attrs.draftId).toBe(firstDraft);
    if (!move) expect(nodes[1].attrs.draftId).not.toBe(firstDraft);
  });
});
