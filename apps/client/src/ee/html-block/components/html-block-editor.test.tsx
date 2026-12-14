import { EditorView } from "@codemirror/view";
import { HtmlBlock } from "@docmost/editor-ext";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Editor, EditorContent, type JSONContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/main.tsx";
import { htmlBlockQueryKey } from "../queries/html-block-query";
import {
  copyHtmlBlock,
  getHtmlBlock,
  saveHtmlBlock,
} from "../services/html-block-service";
import { HtmlBlockScopeProvider } from "../html-block-scope";
import { HtmlBlockEditorProvider } from "./html-block-editor-provider";
import { HtmlBlockView } from "./html-block-view";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../services/html-block-service", () => ({
  saveHtmlBlock: vi.fn(),
  getHtmlBlock: vi.fn(),
  copyHtmlBlock: vi.fn(),
}));
vi.mock("../hooks/use-html-block-access", () => ({
  useHtmlBlockAccess: () => ({ enabled: true, canEdit: true }),
}));

let editor: Editor;
const block = (id: string, pageId = "page") => ({
  id,
  revision: 1,
  pageId,
  templateId: null,
  content: id,
  size: id.length,
  createdAt: "2026-12-13",
});

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  HTMLElement.prototype.scrollIntoView = () => {};
  for (const id of ["first", "second"]) {
    queryClient.setQueryData(htmlBlockQueryKey(id), block(id));
  }
});

afterEach(() => {
  cleanup();
  editor.destroy();
  queryClient.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function setup(
  id = "first",
  size: { width?: number; height?: number } = {},
  history = false,
) {
  renderEditor(
    {
      type: "doc",
      content: [
        { type: "htmlBlock", attrs: { htmlBlockId: id, ...size } },
        { type: "paragraph" },
      ],
    },
    history,
  );
}

function renderEditor(content: JSONContent | string, history = false) {
  editor = new Editor({
    extensions: [StarterKit, HtmlBlock.configure({ view: HtmlBlockView })],
    content,
  });
  Object.assign(editor.storage, { pageId: "page" });
  render(
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>
        <ModalsProvider>
          <HtmlBlockEditorProvider editor={editor}>
            <HtmlBlockScopeProvider history={history}>
              <EditorContent editor={editor} />
            </HtmlBlockScopeProvider>
          </HtmlBlockEditorProvider>
        </ModalsProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

const handle = (edge: string) =>
  document.querySelector<HTMLElement>(`[data-resize-handle="${edge}"]`);

async function selectSize(name: string) {
  fireEvent.click(await screen.findByLabelText("HTML block options"));
  const choices = await screen.findAllByRole("menuitemradio");
  expect(choices.map((item) => item.textContent)).toEqual([
    "Fit to content",
    "Resizable",
  ]);
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
}

it("dismisses HTML block options when the iframe takes focus", async () => {
  setup();
  const frame = await screen.findByTitle("HTML block");
  fireEvent.click(screen.getByLabelText("HTML block options"));
  expect(await screen.findByRole("menu")).toBeTruthy();
  act(() => {
    frame.focus();
    fireEvent.blur(window);
  });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(document.activeElement).toBe(frame);
  expect(screen.getByTitle("HTML block")).toBe(frame);
});

it("switches between fitting and resizing without reloading the HTML", async () => {
  setup();
  const iframe = await screen.findByTitle("HTML block");
  expect(handle("right")).toBeNull();
  await selectSize("Resizable");
  expect(handle("right")).toBeTruthy();
  expect(handle("bottom")).toBeTruthy();
  expect(handle("bottom-left")).toBeTruthy();
  expect(editor.state.doc.firstChild.attrs.height).toBe(480);
  await act(async () => {
    editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "width", 344));
  });
  expect(editor.getHTML()).toContain('data-width="344"');
  await selectSize("Fit to content");
  expect(editor.state.doc.firstChild.attrs).toMatchObject({
    height: null,
    width: null,
  });
  expect(handle("right")).toBeNull();
  expect(screen.getByTitle("HTML block")).toBe(iframe);
});

it("resizes existing height-only blocks and saves both dimensions on release", async () => {
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      readonly pointerId = 1;
    },
  );
  setup("first", { height: 300 });
  await screen.findByTitle("HTML block");
  const frame = handle("right").parentElement;
  vi.spyOn(frame.parentElement, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 800, 300),
  );
  vi.spyOn(frame, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, parseFloat(frame.style.width) || 800, 300),
  );
  function drag(edge: string, dx: number, dy: number) {
    const grip = handle(edge);
    grip.setPointerCapture = vi.fn();
    const start = { pointerId: 1, button: 0, clientX: 400, clientY: 100 };
    fireEvent.pointerDown(grip, start);
    const end = {
      ...start,
      clientX: start.clientX + dx,
      clientY: start.clientY + dy,
    };
    fireEvent.pointerMove(grip, end);
    return { grip, end };
  }
  const attrs = () => editor.state.doc.firstChild.attrs;
  const release = ({ grip, end }: ReturnType<typeof drag>) =>
    act(async () => {
      fireEvent.pointerUp(grip, end);
    });
  const right = drag("right", -100, 80);
  expect(attrs()).toMatchObject({ width: null, height: 300 });
  expect(frame.style.width).toBe("600px");
  await release(right);
  expect(attrs()).toMatchObject({ width: 600, height: 300 });
  await release(drag("bottom", 80, 40));
  expect(attrs()).toMatchObject({ width: 600, height: 340 });
  await release(drag("bottom-left", 40, 30));
  expect(attrs()).toMatchObject({ width: 520, height: 370 });
  fireEvent.pointerCancel(drag("left", 100, 0).grip, { pointerId: 1 });
  expect(frame.style.width).toBe("520px");
  expect(attrs()).toMatchObject({ width: 520, height: 370 });
  await release(drag("bottom-right", 300, -900));
  expect(attrs()).toMatchObject({ width: null, height: 80 });
  const interrupted = drag("right", -40, 0);
  await act(async () => {
    editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "width", 450));
  });
  await release(interrupted);
  expect(attrs()).toMatchObject({ width: 450, height: 80 });
  expect(frame.style.width).toBe("450px");
  expect(saveHtmlBlock).not.toHaveBeenCalled();
});

it("keeps the saved width on a read-only page and after HTML serialization", async () => {
  setup("first", { width: 400, height: 320 });
  await screen.findByTitle("HTML block");
  const html = editor.getHTML();
  expect(html).toContain('data-width="400"');
  await act(async () => {
    editor.commands.setContent(html);
    editor.setEditable(false);
  });
  expect(editor.state.doc.firstChild.attrs).toMatchObject({
    width: 400,
    height: 320,
  });
  expect(handle("right")).toBeNull();
  expect(screen.queryByLabelText("HTML block options")).toBeNull();
});

async function openEditor() {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "Edit HTML" }));
  const code = await screen.findByLabelText("HTML code", {}, { timeout: 5000 });
  return EditorView.findFromDOM(code)!;
}

const save = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
const id = () => editor.state.doc.firstChild?.attrs.htmlBlockId;
function type(view: EditorView) {
  act(() =>
    view.dispatch({
      changes: { from: view.state.doc.length, insert: " draft" },
    }),
  );
}

async function replaceBlock() {
  await act(async () =>
    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(0, "htmlBlockId", "second"),
    ),
  );
}

function startSave() {
  let finish: () => void;
  vi.mocked(saveHtmlBlock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ ...block("first"), revision: 2 });
      }),
  );
  fireEvent.click(save());
  return async () => act(async () => finish());
}

async function openInsertion(selection = { from: 7, to: 13 }) {
  renderEditor("<p>first middle last</p>");
  const update = vi.fn();
  editor.on("update", update);
  const original = editor.state.doc;
  await act(async () => {
    editor.commands.setTextSelection(selection);
    editor.chain().focus().insertHtmlBlock().run();
  });
  const view = EditorView.findFromDOM(
    await screen.findByLabelText("HTML code", {}, { timeout: 5000 }),
  );
  expect(editor.state.doc.eq(original)).toBe(true);
  return { original, view, update };
}

it("cancels insertion without changing the selection, document or undo history", async () => {
  const { original, update } = await openInsertion();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByLabelText("HTML code")).toBeNull());
  expect(editor.state.selection).toMatchObject({ from: 7, to: 13 });
  expect(editor.state.doc.eq(original)).toBe(true);
  expect(editor.can().undo()).toBe(false);
  expect(update).not.toHaveBeenCalled();
  expect(saveHtmlBlock).not.toHaveBeenCalled();
});

it("discards a draft at the cursor without leaving an empty block", async () => {
  const { original, update, view } = await openInsertion({ from: 7, to: 7 });
  type(view);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
  await waitFor(() => expect(screen.queryByLabelText("HTML code")).toBeNull());
  expect(editor.state.doc.eq(original)).toBe(true);
  expect(update).not.toHaveBeenCalled();
  expect(saveHtmlBlock).not.toHaveBeenCalled();
});

it("replaces the selection once after saving and restores the text on undo", async () => {
  const { original, update, view } = await openInsertion();
  type(view);
  vi.mocked(saveHtmlBlock).mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(save());
  await waitFor(() =>
    expect(view.contentDOM.getAttribute("contenteditable")).toBe("true"),
  );
  expect(update).not.toHaveBeenCalled();
  expect(editor.state.doc.eq(original)).toBe(true);

  vi.mocked(saveHtmlBlock).mockResolvedValueOnce(block("inserted"));
  fireEvent.click(save());
  await waitFor(() => expect(screen.queryByLabelText("HTML code")).toBeNull());
  expect(update).toHaveBeenCalledTimes(1);
  expect(editor.state.doc.textContent).toBe("first  last");
  const html = editor.getHTML();
  expect(html).toContain('data-html-block-id="inserted"');
  expect(html).not.toContain("draft");
  await act(async () => {
    editor.commands.undo();
  });
  expect(editor.state.doc.eq(original)).toBe(true);
  expect(editor.can().undo()).toBe(false);
});

it("does not insert at a different cursor while the draft is open", async () => {
  const { view, original } = await openInsertion({ from: 7, to: 7 });
  type(view);
  await act(async () => {
    editor.commands.setTextSelection(1);
  });
  expect(save().disabled).toBe(true);
  expect(editor.state.doc.eq(original)).toBe(true);
  expect(saveHtmlBlock).not.toHaveBeenCalled();
});

it("preserves a collaborator's changes to the selection during Save", async () => {
  const { view } = await openInsertion();
  type(view);
  const finish = startSave();
  await act(async () => {
    editor.view.dispatch(editor.state.tr.insertText("!", 9));
  });
  await finish();
  expect(editor.state.doc.textContent).toBe("first mi!ddle last");
  expect(editor.getHTML()).not.toContain("htmlBlock");
  expect(save().disabled).toBe(true);
  expect(screen.getByText("Copy HTML")).toBeTruthy();
  expect(view.state.doc.toString()).toBe(" draft");
});

it("consumes the slash command without leaving a placeholder on Escape", async () => {
  renderEditor("<p>/html</p>");
  await act(async () => {
    editor.commands.setTextSelection(6);
    editor
      .chain()
      .focus()
      .deleteRange({ from: 1, to: 6 })
      .insertHtmlBlock()
      .run();
  });
  await screen.findByLabelText("HTML code");
  fireEvent.keyDown(document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByLabelText("HTML code")).toBeNull());
  expect(editor.getHTML()).toBe("<p></p>");
  expect(saveHtmlBlock).not.toHaveBeenCalled();
});

it("saves HTML in place without adding a page undo step", async () => {
  const view = await openEditor();
  type(view);
  const finish = startSave();
  await finish();
  expect(saveHtmlBlock).toHaveBeenCalledWith({
    htmlBlockId: "first",
    revision: 1,
    html: "first draft",
    target: { pageId: "page" },
  });
  expect(id()).toBe("first");
  expect(editor.getHTML()).toContain('data-revision="2"');
  expect(editor.can().undo()).toBe(false);
  expect(queryClient.getQueryData(htmlBlockQueryKey("first"))).toMatchObject({
    revision: 2,
    content: "first draft",
  });
});

it("keeps a rejected draft available and reopens with the latest HTML after a conflict", async () => {
  const view = await openEditor();
  type(view);
  vi.mocked(saveHtmlBlock).mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 409 },
  });
  vi.mocked(getHtmlBlock).mockResolvedValue({
    ...block("first"),
    revision: 2,
    content: "remote",
  });
  fireEvent.click(save());
  expect(await screen.findByText("Copy HTML")).toBeTruthy();
  expect(save().disabled).toBe(true);
  expect(view.state.doc.toString()).toBe("first draft");
  await waitFor(() =>
    expect(queryClient.getQueryData(htmlBlockQueryKey("first"))).toMatchObject({
      revision: 2,
      content: "remote",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
  await waitFor(() => expect(screen.queryByLabelText("HTML code")).toBeNull());
  fireEvent.click(await screen.findByRole("button", { name: "Edit HTML" }));
  const reopened = EditorView.findFromDOM(
    await screen.findByLabelText("HTML code"),
  );
  expect(reopened.state.doc.toString()).toBe("remote");
  type(reopened);
  expect(save().disabled).toBe(false);
});

it("keeps a draft when the same block changes remotely", async () => {
  const view = await openEditor();
  type(view);
  vi.mocked(getHtmlBlock).mockResolvedValue({
    ...block("first"),
    revision: 2,
  });
  await act(async () =>
    editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "revision", 2)),
  );
  expect(save().disabled).toBe(true);
  expect(screen.getByText("Copy HTML")).toBeTruthy();
  expect(view.state.doc.toString()).toBe("first draft");
});

it("does not show live HTML as a historical snapshot", async () => {
  setup("first", {}, true);
  expect(
    await screen.findByText(
      "Restoring this page keeps the latest HTML block content.",
    ),
  ).toBeTruthy();
  expect(screen.queryByTitle("HTML block")).toBeNull();
  expect(getHtmlBlock).not.toHaveBeenCalled();
});

it("keeps the open draft when a collaborator replaces the block", async () => {
  const view = await openEditor();
  await replaceBlock();
  expect(view.state.doc.toString()).toBe("first");
  expect(save().disabled).toBe(true);
  type(view);
  expect(save().disabled).toBe(true);
  fireEvent.click(save());
  expect(saveHtmlBlock).not.toHaveBeenCalled();
  expect(id()).toBe("second");
});

it("keeps the draft if a different block arrives during Save", async () => {
  const view = await openEditor();
  type(view);
  const finish = startSave();
  await replaceBlock();
  await finish();
  expect(id()).toBe("second");
  expect(screen.getByText("Copy HTML")).toBeTruthy();
  expect(view.state.doc.toString()).toBe("first draft");
});

it("locks CodeMirror during Save and enables editing again on failure", async () => {
  const view = await openEditor();
  type(view);
  let fail: () => void;
  vi.mocked(saveHtmlBlock).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = () => reject(new Error("offline"));
      }),
  );
  fireEvent.click(save());
  expect(view.contentDOM.getAttribute("contenteditable")).toBe("false");
  type(view);
  expect(view.state.doc.toString()).toBe("first draft");
  await act(async () => fail());
  expect(view.contentDOM.getAttribute("contenteditable")).toBe("true");
  type(view);
  expect(view.state.doc.toString()).toBe("first draft draft");
  const finish = startSave();
  await finish();
  expect(id()).toBe("first");
  expect(editor.state.doc.firstChild.attrs.revision).toBe(2);
  expect(screen.queryByLabelText("HTML code")).toBeNull();
});

it("keeps a deleted block's draft available to copy and confirms discard", async () => {
  const view = await openEditor();
  type(view);
  await act(async () => editor.view.dispatch(editor.state.tr.delete(0, 1)));
  expect(screen.getByText("Copy HTML")).toBeTruthy();
  expect(save().disabled).toBe(true);
  expect(EditorView.findFromDOM(screen.getByLabelText("HTML code"))).toBe(view);
  expect(view.state.doc.toString()).toBe("first draft");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(await screen.findByText("Unsaved changes")).toBeTruthy();
});

it("lets an editor retry a failed copy without replacing the original on failure", async () => {
  queryClient.setQueryData(
    htmlBlockQueryKey("other"),
    block("other", "source"),
  );
  vi.mocked(copyHtmlBlock)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ id: "local" });
  vi.mocked(getHtmlBlock).mockResolvedValue(block("local"));
  setup("other");
  const copy = await screen.findByRole<HTMLButtonElement>("button", {
    name: "Copy here",
  });
  fireEvent.click(copy);
  await waitFor(() => expect(copyHtmlBlock).toHaveBeenCalledTimes(1));
  expect(id()).toBe("other");
  await waitFor(() => expect(copy.disabled).toBe(false));
  fireEvent.click(copy);
  await waitFor(() => expect(id()).toBe("local"));
  expect(await screen.findByRole("button", { name: "Edit HTML" })).toBeTruthy();
});
