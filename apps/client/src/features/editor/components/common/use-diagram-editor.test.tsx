import { Editor, findChildren, type JSONContent } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { DOMSerializer } from "@tiptap/pm/model";
import {
  Drawio,
  Excalidraw,
  Tab,
  TabLabel,
  TabPanel,
  Tabs,
  UniqueID,
} from "@docmost/editor-ext";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { afterEach, expect, it, vi } from "vitest";
import { validate as isUuid } from "uuid";
import {
  discardDiagramDraft,
  readDiagramDraft,
  writeDiagramDraft,
} from "@/features/attachments/services/diagram-service";
import type { DiagramType } from "@/features/attachments/types/attachment.types";
import {
  getAttachmentInfo,
  uploadFile,
} from "@/features/page/services/page-service";
import { DiagramActionsMenu } from "./diagram-actions-menu";
import { notifyDiagramSaveError } from "./diagram-save-error";
import { useDiagramDraft } from "./use-diagram-draft";
import { diagramNodeUpdater, useDiagramEditor } from "./use-diagram-editor";

vi.mock("@/i18n", () => ({ default: { t: (key: string) => key } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/page/services/page-service", () => ({
  getAttachmentInfo: vi.fn(),
  uploadFile: vi.fn(),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock(
  "@/features/attachments/services/diagram-service",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/features/attachments/services/diagram-service")
    >()),
    readDiagramDraft: vi.fn(),
    discardDiagramDraft: vi.fn(async () => {}),
    writeDiagramDraft: vi.fn(async () => "updated-checkpoint"),
  }),
);
vi.mock("./diagram-save-error", () => ({ notifyDiagramSaveError: vi.fn() }));
vi.mock("./diagram-history-modal", () => ({
  DiagramHistoryModal: ({ onRestore }) => (
    <button onClick={() => onRestore({ id: "older", fileName: "old.svg" })}>
      Restore
    </button>
  ),
}));

let editor: Editor;
const diagram = (type: DiagramType, id?: string): JSONContent => ({
  type,
  attrs: { id, attachmentId: "shared", src: "/diagram.svg" },
});

function openPage(content: JSONContent[]) {
  editor = new Editor({
    extensions: [
      StarterKit,
      Tabs,
      Tab,
      TabLabel,
      TabPanel,
      Drawio.extend({ addNodeView: null }),
      Excalidraw.extend({ addNodeView: null }),
      UniqueID.configure({ types: ["drawio", "excalidraw"] }),
    ],
    content: { type: "doc", content },
  });
  Object.assign(editor.storage, { pageId: "page" });
  return editor;
}

afterEach(() => {
  cleanup();
  editor?.destroy();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each(["drawio", "excalidraw"] as const)(
  "keeps the surviving %s copy on its revision if the original is deleted during upload",
  async (type) => {
    openPage([diagram(type, "original"), diagram(type, "copy")]);
    const session = {
      draft: { pageId: "page", type, draftId: "draft" },
      fileName: "diagram.svg",
      previousAttachmentId: "shared",
      draftBaseAttachmentId: "shared",
      initial: null,
      recovered: false,
      zoom: null,
      update: diagramNodeUpdater(editor, type, "shared", 0),
    };
    vi.mocked(uploadFile).mockImplementationOnce(async () => {
      editor.view.dispatch(editor.state.tr.delete(0, 1));
      return { id: "new", fileName: "diagram.svg", fileSize: 10 } as Awaited<
        ReturnType<typeof uploadFile>
      >;
    });
    const onClose = vi.fn();
    const { result } = renderHook(() => useDiagramDraft({ session, onClose }));
    act(() => {
      result.current.markChanged();
      result.current.publish(() => "<svg/>");
    });
    await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledOnce());
    expect(uploadFile).toHaveBeenCalledOnce();
    expect(editor.state.doc.firstChild.attrs).toMatchObject({
      id: "copy",
      attachmentId: "shared",
    });
    expect(writeDiagramDraft).toHaveBeenCalledWith(
      session.draft,
      expect.any(File),
      { publishId: expect.any(String), baseAttachmentId: "shared" },
    );
    expect(
      isUuid(vi.mocked(writeDiagramDraft).mock.calls[0][2].publishId),
    ).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  },
);

function openHistory(type: DiagramType = "drawio") {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  editor.commands.setNodeSelection(0);
  render(
    <MantineProvider env="test">
      <DiagramActionsMenu editor={editor} type={type} hasAttachment />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More options" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Diagram history" }));
}

it("captures the block when history opens, before a different copy moves into its position", async () => {
  openPage([diagram("drawio", "original"), diagram("drawio", "copy")]);
  openHistory();
  act(() => editor.view.dispatch(editor.state.tr.delete(0, 1)));
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  await waitFor(() =>
    expect(notifyDiagramSaveError).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          "This diagram changed while you were editing. Reopen it to continue.",
      }),
    ),
  );
  expect(uploadFile).not.toHaveBeenCalled();
  expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("shared");
});

it.each([
  ["a lost response", new Error("Connection lost"), "shared"],
  [
    "a deleted base",
    infoError(400, "Invalid previous diagram revision"),
    "older",
  ],
] as const)(
  "retries a history restore after %s",
  async (_cause, error, retryBase) => {
    openPage([diagram("drawio", "original")]);
    vi.mocked(getAttachmentInfo)
      .mockResolvedValueOnce({ id: "shared" } as Awaited<
        ReturnType<typeof getAttachmentInfo>
      >)
      .mockRejectedValueOnce(infoError(404, "File not found"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(["<svg/>"]),
      })),
    );
    vi.mocked(uploadFile)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({
        id: "restored",
        fileName: "old.svg",
      } as Awaited<ReturnType<typeof uploadFile>>);
    openHistory();
    const restore = screen.getByRole("button", { name: "Restore" });
    fireEvent.click(restore);
    await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledOnce());
    fireEvent.click(restore);
    await waitFor(() =>
      expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("restored"),
    );
    const [first, retry] = vi.mocked(uploadFile).mock.calls;
    expect(isUuid(first[2].publishId)).toBe(true);
    expect(first[2].previousAttachmentId).toBe("shared");
    expect(retry[2].previousAttachmentId).toBe(retryBase);
    if (retryBase === "shared")
      expect(retry[2].publishId).toBe(first[2].publishId);
  },
);

it.each(["drawio", "excalidraw"] as const)(
  "restores a surviving %s version after the displayed attachment was deleted",
  async (type) => {
    openPage([
      {
        type,
        attrs: {
          id: "block",
          attachmentId: "deleted",
          src: "/deleted.svg",
          width: 240,
        },
      },
    ]);
    vi.mocked(getAttachmentInfo).mockRejectedValueOnce(
      infoError(404, "File not found"),
    );
    const fetchFile = vi.fn(async (url: string) =>
      url.endsWith("/old.svg")
        ? new Response("<svg/>")
        : new Response(null, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchFile);
    vi.mocked(uploadFile).mockResolvedValueOnce({
      id: "restored",
      fileName: "old.svg",
      fileSize: 6,
    } as Awaited<ReturnType<typeof uploadFile>>);

    openHistory(type);
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    await waitFor(() =>
      expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("restored"),
    );
    expect(getAttachmentInfo).toHaveBeenCalledWith("deleted");
    expect(uploadFile).toHaveBeenCalledWith(
      expect.any(File),
      { pageId: "page" },
      {
        type,
        previousAttachmentId: "older",
        publishId: expect.any(String),
      },
    );
    expect(fetchFile).toHaveBeenCalledTimes(1);
    expect(editor.state.doc.firstChild.attrs.width).toBe(240);
  },
);

it("does not restore from a different attachment on a permission error", async () => {
  openPage([diagram("drawio", "original")]);
  const denied = infoError(403, "Forbidden");
  vi.mocked(getAttachmentInfo).mockRejectedValueOnce(denied);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("<svg/>")),
  );
  openHistory();
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  await waitFor(() =>
    expect(notifyDiagramSaveError).toHaveBeenCalledWith(denied),
  );
  expect(uploadFile).not.toHaveBeenCalled();
});

it("keeps the stored dimensions when the current SVG is missing during restore", async () => {
  openPage([
    {
      type: "drawio",
      attrs: {
        id: "block",
        attachmentId: "shared",
        src: "/missing.svg",
        width: 240,
      },
    },
  ]);
  vi.mocked(getAttachmentInfo).mockResolvedValueOnce({
    id: "shared",
  } as Awaited<ReturnType<typeof getAttachmentInfo>>);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/old.svg")
        ? new Response("<svg/>")
        : new Response(null, { status: 404 }),
    ),
  );
  vi.mocked(uploadFile).mockResolvedValueOnce({
    id: "restored",
    fileName: "old.svg",
    fileSize: 6,
  } as Awaited<ReturnType<typeof uploadFile>>);
  openHistory();
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  await waitFor(() =>
    expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("restored"),
  );
  expect(editor.state.doc.firstChild.attrs.width).toBe(240);
  expect(vi.mocked(uploadFile).mock.calls[0][2].previousAttachmentId).toBe(
    "shared",
  );
});

it("gives a pasted reference its own block ID even when it shares the attachment", () => {
  openPage([diagram("drawio", "original"), { type: "paragraph" }]);
  const update = diagramNodeUpdater(editor, "drawio", "shared", 0);
  const copy = DOMSerializer.fromSchema(editor.schema).serializeNode(
    editor.state.doc.firstChild,
  ) as HTMLElement;
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(paste, "clipboardData", {
    value: {
      getData: (format: string) =>
        format === "text/html" ? copy.outerHTML : "",
    },
  });
  editor.view.dom.dispatchEvent(paste);
  const blocks = findChildren(
    editor.state.doc,
    (node) => node.type.name === "drawio",
  );
  expect(blocks).toHaveLength(2);
  expect(blocks[1].node.attrs.id).toBeTruthy();
  expect(blocks[1].node.attrs.id).not.toBe("original");
  editor.view.dispatch(editor.state.tr.delete(0, 1));
  expect(() => update({ attachmentId: "new" })).toThrow();
  expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("shared");
});

it.each(["drawio", "excalidraw"] as const)(
  "follows a legacy %s block when text shifts it, and rejects a stale revision",
  (type) => {
    openPage([diagram(type), diagram(type)]);
    const update = diagramNodeUpdater(editor, type, "shared", 0);
    editor.view.dispatch(
      editor.state.tr.insert(0, editor.schema.nodes.paragraph.create()),
    );
    update({ attachmentId: "new" });
    expect(editor.state.doc.child(1).attrs.attachmentId).toBe("new");
    expect(editor.state.doc.child(2).attrs.attachmentId).toBe("shared");
    expect(() => update({ attachmentId: "stale" })).toThrow();
  },
);

it("rejects a save after the editor switches to a different template", () => {
  openPage([diagram("drawio", "block")]);
  Object.assign(editor.storage, { pageId: undefined, templateId: "first" });
  const update = diagramNodeUpdater(editor, "drawio", "shared", 0);
  Object.assign(editor.storage, { templateId: "second" });
  expect(() => update({ attachmentId: "new" })).toThrow();
  expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("shared");
});

it.each(["drawio", "excalidraw"] as const)(
  "duplicating a tab isolates %s block IDs and private drafts",
  (type) => {
    const saved = diagram(type, "original");
    saved.attrs.draftId = "20000000-0000-4000-8000-000000000002";
    const unpublished = {
      type,
      attrs: { id: "placeholder", draftId: "unpublished-draft" },
    };
    openPage([
      {
        type: "tabs",
        content: [
          {
            type: "tab",
            attrs: { id: "tab" },
            content: [
              { type: "tabLabel" },
              { type: "tabPanel", content: [saved, unpublished] },
            ],
          },
        ],
      },
    ]);
    const blocks = () =>
      findChildren(editor.state.doc, (node) => node.type.name === type);
    const update = diagramNodeUpdater(editor, type, "shared", blocks()[0].pos);
    editor.commands.duplicateTab(0, 0);
    const [original, placeholder, copy, copiedPlaceholder] = blocks();
    expect(copy.node.attrs.id).toBeTruthy();
    expect(copy.node.attrs.id).not.toBe(original.node.attrs.id);
    expect(original.node.attrs.draftId).toBe(saved.attrs.draftId);
    expect(copy.node.attrs.attachmentId).toBe(original.node.attrs.attachmentId);
    expect(isUuid(copy.node.attrs.draftId)).toBe(true);
    expect(copy.node.attrs.draftId).not.toBe(original.node.attrs.draftId);
    expect(copy.node.attrs.draftId).not.toBe(original.node.attrs.attachmentId);
    expect(placeholder.node.attrs.draftId).toBe(unpublished.attrs.draftId);
    expect(copiedPlaceholder.node.attrs.draftId).toBeNull();
    editor.view.dispatch(
      editor.state.tr.delete(original.pos, original.pos + 1),
    );
    expect(() => update({ attachmentId: "new" })).toThrow();
    expect(blocks()[1].node.attrs.attachmentId).toBe("shared");
  },
);

const revisionId = "10000000-0000-4000-8000-000000000001";
const draftId = "20000000-0000-4000-8000-000000000002";
const privateSvg = new Blob(["<svg><text>private edits</text></svg>"], {
  type: "image/svg+xml",
});
const privateDraft = {
  file: privateSvg,
  checkpointId: "40000000-0000-4000-8000-000000000004",
  publishId: "30000000-0000-4000-8000-000000000003",
  baseAttachmentId: revisionId,
};

function stubFileError(status = 404, message = "Not Found") {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ statusCode: status, message }, { status }),
      ),
  );
}

function infoError(status: number, message: string) {
  return { isAxiosError: true, response: { status, data: { message } } };
}

async function openSavedDiagram(
  type: DiagramType,
  target: { pageId: string } | { templateId: string } = { pageId: "page" },
  attrs: Record<string, unknown> = {},
  choose?: () => Promise<void>,
) {
  const fileName = `Network.${type}.svg`;
  openPage([
    {
      type,
      attrs: {
        id: "block",
        attachmentId: revisionId,
        draftId,
        src: `/api/files/${revisionId}/${fileName}`,
        title: fileName,
        ...attrs,
      },
    },
  ]);
  Object.assign(editor.storage, { pageId: undefined, ...target });
  const { result } = renderHook(() => useDiagramEditor(editor, type));
  const open = () => result.current.open(editor.state.doc.firstChild, () => 0);
  if (choose) {
    let opening: Promise<void>;
    act(() => {
      opening = open();
    });
    await choose();
    await act(() => opening);
  } else {
    await act(open);
  }
  return result.current.session;
}

function renderVersionPicker() {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  render(
    <MantineProvider env="test">
      <ModalsProvider>{null}</ModalsProvider>
    </MantineProvider>,
  );
}

const olderRevisionId = "40000000-0000-4000-8000-000000000004";

function stubPublishedSvg() {
  const published = new Blob(["<svg><text>Published</text></svg>"]);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, blob: () => published }),
  );
  return published;
}

it.each([
  ["drawio", [null, null, null], 0, revisionId],
  ["excalidraw", [null, revisionId, revisionId], 1, revisionId],
  ["drawio", [draftId, draftId, draftId], 0, draftId],
] as const)(
  "separates previously saved %s copies and keeps the original private draft",
  async (type, draftIds, original, savedKey) => {
    const published = stubPublishedSvg();
    vi.mocked(readDiagramDraft).mockImplementation(async (draft) =>
      draft.draftId === savedKey ? privateDraft : null,
    );
    const content = draftIds.map((stored, index) => ({
      type,
      attrs: {
        id: `block-${index}`,
        attachmentId: revisionId,
        src: "/diagram.svg",
        draftId: stored,
      },
    }));
    openPage(content);
    const { result } = renderHook(() => useDiagramEditor(editor, type));
    const open = (pos: number) =>
      act(() => result.current.open(editor.state.doc.nodeAt(pos), () => pos));

    const other = original === 0 ? 1 : 0;
    await open(other);
    expect(result.current.session?.initial).toBe(published);
    const keys = () =>
      findChildren(editor.state.doc, (node) => node.type.name === type).map(
        ({ node }) => node.attrs.draftId || node.attrs.attachmentId,
      );
    const separate = keys();
    expect(new Set(separate).size).toBe(3);
    expect(separate[original]).toBe(savedKey);
    expect(separate.every((key) => isUuid(key))).toBe(true);

    await open(original);
    expect(result.current.session?.initial).toBe(privateSvg);
    expect(result.current.session?.draft.draftId).toBe(savedKey);

    // Another editor can open the same legacy document before receiving these IDs.
    editor.destroy();
    openPage(content);
    const otherEditor = renderHook(() => useDiagramEditor(editor, type));
    await act(() =>
      otherEditor.result.current.open(editor.state.doc.nodeAt(2), () => 2),
    );
    expect(keys()).toEqual(separate);
  },
);

it("recovers a draft based on the same UUID in a legacy block with uppercase IDs", async () => {
  const base = "a0000000-0000-4000-8000-00000000000b";
  stubPublishedSvg();
  vi.mocked(readDiagramDraft).mockResolvedValue({
    ...privateDraft,
    baseAttachmentId: base,
  });
  const session = await openSavedDiagram(
    "drawio",
    { pageId: "page" },
    { attachmentId: base.toUpperCase() },
  );
  expect(session?.initial).toBe(privateSvg);
  expect(session.previousAttachmentId).toBe(base.toUpperCase());
});

it.each([
  ["drawio", { pageId: "page" }, olderRevisionId],
  ["excalidraw", { templateId: "template" }, undefined],
] as const)(
  "opens the published %s version by default and leaves the private draft available",
  async (type, target, baseAttachmentId) => {
    renderVersionPicker();
    const published = stubPublishedSvg();
    vi.mocked(readDiagramDraft).mockResolvedValue({
      ...privateDraft,
      baseAttachmentId,
    });
    const session = await openSavedDiagram(type, target, {}, async () => {
      const button = await screen.findByRole("button", {
        name: "Open published version",
      });
      await waitFor(() => expect(document.activeElement).toBe(button));
      fireEvent.click(button);
    });
    expect(session?.initial).toBe(published);
    expect(session).toMatchObject({
      recovered: false,
      draftBaseAttachmentId: revisionId,
      checkpointId: privateDraft.checkpointId,
    });
    expect(session.publishId).toBeUndefined();
    const onClose = vi.fn();
    const { result } = renderHook(() => useDiagramDraft({ session, onClose }));
    act(() => result.current.publish(() => "<svg/>"));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(uploadFile).not.toHaveBeenCalled();
    expect(writeDiagramDraft).not.toHaveBeenCalled();
    expect(discardDiagramDraft).not.toHaveBeenCalled();
    expect(editor.state.doc.firstChild.attrs.attachmentId).toBe(revisionId);
  },
);

it("opens an older draft only by choice, keeps its original base, and publishes against the displayed revision", async () => {
  renderVersionPicker();
  stubPublishedSvg();
  vi.mocked(readDiagramDraft).mockResolvedValue({
    ...privateDraft,
    baseAttachmentId: olderRevisionId,
  });
  const session = await openSavedDiagram(
    "excalidraw",
    { templateId: "template" },
    {},
    async () => {
      const button = await screen.findByRole("button", {
        name: "Open my draft",
      });
      expect(
        screen.getByText(/published diagram has changed since/),
      ).toBeTruthy();
      expect(uploadFile).not.toHaveBeenCalled();
      fireEvent.click(button);
    },
  );
  expect(session?.initial).toBe(privateSvg);
  expect(session).toMatchObject({
    previousAttachmentId: revisionId,
    recovered: true,
    publishId: privateDraft.publishId,
    checkpointId: privateDraft.checkpointId,
  });
  const onClose = vi.fn();
  const { result } = renderHook(() => useDiagramDraft({ session, onClose }));
  act(() => {
    result.current.markChanged();
    result.current.autosave(() => "<svg><path/></svg>");
  });
  await waitFor(() => expect(writeDiagramDraft).toHaveBeenCalledOnce());
  const checkpoint = vi.mocked(writeDiagramDraft).mock.calls[0][2];
  expect(checkpoint.baseAttachmentId).toBe(olderRevisionId);
  expect(checkpoint.expectedCheckpointId).toBe(privateDraft.checkpointId);
  vi.mocked(uploadFile).mockResolvedValueOnce({
    id: "chosen-draft",
    fileName: session.fileName,
    fileSize: 20,
  } as Awaited<ReturnType<typeof uploadFile>>);
  act(() => result.current.publish(() => "<svg><path/></svg>"));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(uploadFile).toHaveBeenCalledWith(
    expect.any(File),
    { templateId: "template" },
    {
      type: "excalidraw",
      previousAttachmentId: revisionId,
      publishId: checkpoint.publishId,
    },
  );
  expect(editor.state.doc.firstChild.attrs.attachmentId).toBe("chosen-draft");
  expect(discardDiagramDraft).toHaveBeenCalledWith(
    session.draft,
    "updated-checkpoint",
  );
});

it.each(["Escape", "Close"])(
  "dismisses with %s without touching either version",
  async (action) => {
    renderVersionPicker();
    stubPublishedSvg();
    vi.mocked(readDiagramDraft).mockResolvedValue({
      ...privateDraft,
      baseAttachmentId: olderRevisionId,
    });
    const session = await openSavedDiagram(
      "drawio",
      { pageId: "page" },
      {},
      async () => {
        const button = await screen.findByRole("button", {
          name: "Open published version",
        });
        if (action === "Escape") fireEvent.keyDown(button, { key: "Escape" });
        else fireEvent.click(screen.getByRole("button", { name: "Close" }));
      },
    );
    expect(session).toBeNull();
    expect(editor.state.doc.firstChild.attrs.attachmentId).toBe(revisionId);
    expect(uploadFile).not.toHaveBeenCalled();
    expect(writeDiagramDraft).not.toHaveBeenCalled();
    expect(discardDiagramDraft).not.toHaveBeenCalled();
  },
);

it.each(["Cancel", "Open my draft"])(
  "offers %s when a newer revision exists but its SVG is missing",
  async (choice) => {
    renderVersionPicker();
    stubFileError();
    vi.mocked(getAttachmentInfo).mockResolvedValue({
      id: revisionId,
    } as Awaited<ReturnType<typeof getAttachmentInfo>>);
    vi.mocked(readDiagramDraft).mockResolvedValue({
      ...privateDraft,
      baseAttachmentId: olderRevisionId,
    });
    const session = await openSavedDiagram(
      "drawio",
      { pageId: "page" },
      {},
      async () => {
        const cancel = await screen.findByRole("button", { name: "Cancel" });
        await waitFor(() => expect(document.activeElement).toBe(cancel));
        expect(screen.getByText(/published file is unavailable/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: choice }));
      },
    );
    if (choice === "Cancel") expect(session).toBeNull();
    else
      expect(session).toMatchObject({
        recovered: true,
        initial: privateSvg,
        draftBaseAttachmentId: olderRevisionId,
        previousAttachmentId: revisionId,
      });
    expect(uploadFile).not.toHaveBeenCalled();
    expect(discardDiagramDraft).not.toHaveBeenCalled();
  },
);

it("checks the displayed revision again when a recovery choice is made", async () => {
  renderVersionPicker();
  stubPublishedSvg();
  vi.mocked(readDiagramDraft).mockResolvedValue({
    ...privateDraft,
    baseAttachmentId: olderRevisionId,
  });
  const session = await openSavedDiagram(
    "drawio",
    { pageId: "page" },
    {},
    async () => {
      const button = await screen.findByRole("button", {
        name: "Open my draft",
      });
      editor.view.dispatch(
        editor.state.tr.setNodeAttribute(0, "attachmentId", "another-version"),
      );
      fireEvent.click(button);
    },
  );
  expect(session).toBeNull();
  expect(notifyDiagramSaveError).toHaveBeenCalledOnce();
  expect(discardDiagramDraft).not.toHaveBeenCalled();
  expect(editor.state.doc.firstChild.attrs.attachmentId).toBe(
    "another-version",
  );
});

it.each([
  ["drawio", { pageId: "page" }, undefined, undefined],
  [
    "excalidraw",
    { templateId: "template" },
    privateDraft.publishId,
    olderRevisionId,
  ],
] as const)(
  "recovers a deleted %s diagram from its owner's private draft",
  async (type, target, publishId, baseAttachmentId) => {
    stubFileError();
    vi.mocked(getAttachmentInfo).mockRejectedValue(
      infoError(404, "File not found"),
    );
    vi.mocked(readDiagramDraft).mockResolvedValue({
      file: privateSvg,
      checkpointId: privateDraft.checkpointId,
      publishId,
      baseAttachmentId,
    });
    const session = await openSavedDiagram(type, target);
    const draft = { ...target, type, draftId };
    expect(readDiagramDraft).toHaveBeenCalledWith(draft);
    expect(session?.initial).toBe(privateSvg);
    expect(session.publishId).toBe(publishId);
    expect(getAttachmentInfo).toHaveBeenCalledWith(revisionId);
    expect(session.recovered).toBe(true);
    expect(session.previousAttachmentId).toBeUndefined();
    expect(notifications.show).toHaveBeenCalledWith({
      color: "gray",
      message:
        "Your private draft was recovered. Saving will create a new diagram.",
    });
    expect(editor.state.doc.firstChild.attrs.attachmentId).toBe(revisionId);
    const fileName = `Network.${type}.svg`;
    vi.mocked(uploadFile).mockResolvedValueOnce({
      id: "replacement",
      fileName,
      fileSize: 32,
    } as Awaited<ReturnType<typeof uploadFile>>);
    const onClose = vi.fn();
    const { result } = renderHook(() => useDiagramDraft({ session, onClose }));
    act(() =>
      result.current.publish(() => "<svg><text>private edits</text></svg>"),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: fileName }),
      target,
      expect.objectContaining({ type }),
    );
    expect(
      vi.mocked(uploadFile).mock.calls[0][2]?.previousAttachmentId,
    ).toBeUndefined();
    expect(editor.state.doc.firstChild.attrs).toMatchObject({
      id: "block",
      attachmentId: "replacement",
      draftId,
    });
    expect(discardDiagramDraft).toHaveBeenCalledWith(
      draft,
      privateDraft.checkpointId,
    );
  },
);

it("keeps the published revision when its SVG cannot be read from storage", async () => {
  stubFileError(404, "File not found");
  vi.mocked(readDiagramDraft).mockResolvedValue(privateDraft);
  vi.mocked(getAttachmentInfo).mockResolvedValue({
    id: revisionId,
  } as Awaited<ReturnType<typeof getAttachmentInfo>>);
  const session = await openSavedDiagram("drawio");
  expect(session?.initial).toBe(privateSvg);
  expect(session.previousAttachmentId).toBe(revisionId);
  expect(notifications.show).toHaveBeenCalledWith({
    color: "gray",
    message: "Your unpublished diagram draft was recovered.",
  });
});

it.each([
  [401, "Unauthorized"],
  [403, "Forbidden"],
  [503, "Service Unavailable"],
] as const)(
  "keeps a %s %s file error from starting a new diagram",
  async (status, message) => {
    stubFileError(status, message);
    vi.mocked(readDiagramDraft).mockResolvedValue(privateDraft);
    expect(await openSavedDiagram("drawio")).toBeNull();
    expect(notifyDiagramSaveError).toHaveBeenCalledOnce();
    expect(getAttachmentInfo).not.toHaveBeenCalled();
    expect(discardDiagramDraft).not.toHaveBeenCalled();
  },
);

it.each([
  [403, "Forbidden"],
  [404, "Space permissions not found"],
  [404, "Workspace not found"],
  [503, "Service Unavailable"],
] as const)(
  "keeps the draft when the metadata check returns %s %s",
  async (status, message) => {
    stubFileError();
    vi.mocked(readDiagramDraft).mockResolvedValue(privateDraft);
    const error = infoError(status, message);
    vi.mocked(getAttachmentInfo).mockRejectedValue(error);
    expect(await openSavedDiagram("excalidraw")).toBeNull();
    expect(notifyDiagramSaveError).toHaveBeenCalledWith(error);
    expect(discardDiagramDraft).not.toHaveBeenCalled();
  },
);

it("keeps the private draft when the file request fails to reach the server", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  vi.mocked(readDiagramDraft).mockResolvedValue(privateDraft);
  expect(await openSavedDiagram("excalidraw")).toBeNull();
  expect(notifyDiagramSaveError).toHaveBeenCalledOnce();
  expect(getAttachmentInfo).not.toHaveBeenCalled();
  expect(discardDiagramDraft).not.toHaveBeenCalled();
});

it("reports the missing diagram when its private draft is also gone", async () => {
  stubFileError();
  vi.mocked(readDiagramDraft).mockResolvedValue(null);
  expect(await openSavedDiagram("drawio")).toBeNull();
  expect(notifyDiagramSaveError).toHaveBeenCalledOnce();
  expect(getAttachmentInfo).not.toHaveBeenCalled();
  expect(uploadFile).not.toHaveBeenCalled();
});

it("checks the attachment ID of a legacy block without a preview URL before opening it", async () => {
  stubFileError();
  vi.mocked(readDiagramDraft).mockResolvedValue(null);
  expect(
    await openSavedDiagram("drawio", { pageId: "page" }, { src: "" }),
  ).toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining(`/api/files/${revisionId}/Network.drawio.svg`),
    expect.anything(),
  );
  expect(notifyDiagramSaveError).toHaveBeenCalledOnce();
});

it("preserves the permission error when the private draft cannot be read", async () => {
  stubFileError();
  const error = infoError(403, "Forbidden");
  vi.mocked(readDiagramDraft).mockRejectedValue(error);
  expect(await openSavedDiagram("excalidraw")).toBeNull();
  expect(notifyDiagramSaveError).toHaveBeenCalledWith(error);
  expect(getAttachmentInfo).not.toHaveBeenCalled();
});

it("rejects recovery if the block's revision changes during the metadata check", async () => {
  stubFileError();
  vi.mocked(readDiagramDraft).mockResolvedValue(privateDraft);
  vi.mocked(getAttachmentInfo).mockImplementationOnce(async () => {
    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(0, "attachmentId", "changed"),
    );
    throw infoError(404, "File not found");
  });
  expect(await openSavedDiagram("drawio")).toBeNull();
  expect(notifyDiagramSaveError).toHaveBeenCalledWith(
    expect.objectContaining({
      message:
        "This diagram changed while you were editing. Reopen it to continue.",
    }),
  );
  expect(notifications.show).not.toHaveBeenCalled();
});

it.each(["drawio", "excalidraw"] as const)(
  "keeps a %s block selectable when its preview fails to load",
  (type) => {
    const extension = type === "drawio" ? Drawio : Excalidraw;
    editor = new Editor({
      extensions: [
        StarterKit,
        extension.configure({ resize: { enabled: true } }),
      ],
      content: { type: "doc", content: [diagram(type, "block")] },
    });
    const block = editor.view.nodeDOM(0) as HTMLElement;
    const preview = block.querySelector("img");
    expect(block.style.pointerEvents).toBe("none");
    preview.dispatchEvent(new Event("error"));
    expect(block.style.pointerEvents).toBe("");
    expect(preview.classList.contains("media-pulse")).toBe(false);
  },
);
