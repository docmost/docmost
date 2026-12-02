import { Subpages } from "@docmost/editor-ext";
import { MantineProvider } from "@mantine/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Editor, EditorContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { pageEditorBindingAtom } from "@/features/editor/atoms/editor-atoms";
import { SpaceHomeContext } from "./space-home-context";
import SubpagesView from "./subpages-view";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
const querySubpages = vi.hoisted(() => vi.fn());
vi.mock("./use-subpages", () => ({ useSubpages: querySubpages }));

const editors: Editor[] = [];
const child = {
  id: "child",
  slugId: "child",
  title: "Checklist",
  hasChildren: false,
};
const legacyBlock = '<div data-type="subpages" data-sort-by="recent"></div>';
const settingsButton = () =>
  screen.getByRole("button", { name: "Subpages settings" });

function show(
  content: string,
  {
    editable = true,
    rootSpaceId = "",
    path = "/",
    pageId = undefined as string | undefined,
    spaceHome = null as { pageId: string; spaceId: string } | null,
  } = {},
) {
  const editor = new Editor({
    extensions: [
      StarterKit,
      Subpages.configure({ view: SubpagesView, rootSpaceId }),
    ],
    content,
    editable,
  });
  // @ts-ignore
  editor.storage.pageId = pageId;
  editors.push(editor);
  const store = createStore();
  const { unmount } = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <MantineProvider env="test">
          <SpaceHomeContext.Provider value={spaceHome}>
            <EditorContent editor={editor} />
          </SpaceHomeContext.Provider>
        </MantineProvider>
      </MemoryRouter>
    </Provider>,
  );
  return { editor, store, unmount };
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= (media) => ({
    media,
    matches: false,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
});
beforeEach(() => {
  querySubpages
    .mockReset()
    .mockReturnValue({ subpages: [child], isLoading: false });
});
afterEach(() => {
  cleanup();
  editors.splice(0).forEach((editor) => editor.destroy());
});

it("refreshes the current page and only its expanded branches", async () => {
  const refreshRoot = vi.fn();
  const refreshChild = vi.fn();
  querySubpages.mockImplementation(({ pageId }, _sortBy, { enabled = true } = {}) => {
    if (pageId === child.id) {
      return { subpages: [], refetch: enabled ? refreshChild : undefined };
    }
    return {
      subpages: [{ ...child, hasChildren: true }],
      refetch: refreshRoot,
    };
  });
  show(legacyBlock);
  const refresh = screen.getByRole("button", { name: "Refresh subpages" });
  async function refreshList() {
    await act(async () => {
      fireEvent.click(refresh);
    });
  }

  await refreshList();
  expect(refreshRoot).toHaveBeenCalledTimes(1);
  expect(refreshChild).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^Expand/ }));
  await refreshList();
  expect(refreshRoot).toHaveBeenCalledTimes(2);
  expect(refreshChild).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /^Collapse/ }));
  await refreshList();
  expect(refreshRoot).toHaveBeenCalledTimes(3);
  expect(refreshChild).toHaveBeenCalledTimes(1);
});

it("lists the space's root pages only for the home page on the space home", () => {
  const spaceHome = { pageId: "home", spaceId: "space-1" };
  show(legacyBlock, { path: "/s/team", pageId: "home", spaceHome });
  expect(querySubpages).toHaveBeenLastCalledWith({ spaceId: "space-1" }, "recent");
  cleanup();

  show(legacyBlock, {
    path: "/s/team",
    pageId: "synced-source",
    rootSpaceId: "space-1",
    spaceHome,
  });
  expect(querySubpages).toHaveBeenLastCalledWith(
    { pageId: "synced-source" },
    "recent",
  );
  cleanup();

  show(legacyBlock, { path: "/s/team/p/home", pageId: "home" });
  expect(querySubpages).toHaveBeenLastCalledWith({ pageId: "home" }, "recent");
});

it("nests report headings under the current section and follows heading edits", async () => {
  const { editor } = show(
    legacyBlock +
      "<h2>Section</h2><blockquote><h4>Aside</h4>" +
      '<div data-type="subpages" data-heading="Inside"></div></blockquote>' +
      '<div data-type="subpages" data-heading="Following"></div>',
  );
  expect(
    screen.getByRole("heading", { name: "Subpages", level: 2 }),
  ).toBeTruthy();
  await screen.findByRole("heading", { name: "Inside", level: 5 });
  await screen.findByRole("heading", { name: "Following", level: 3 });
  await act(async () => {
    const pos = editor.state.doc.firstChild.nodeSize;
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, { level: 3 }),
    );
  });
  await screen.findByRole("heading", { name: "Following", level: 4 });
});

it("preserves the block's name and heading visibility on a space home", async () => {
  const { editor, unmount } = show(legacyBlock);
  expect(screen.getByRole("heading", { name: "Subpages" })).toBeTruthy();
  fireEvent.click(settingsButton());
  fireEvent.change(screen.getByRole("textbox", { name: "Heading" }), {
    target: { value: "  Project guide  " },
  });
  fireEvent.click(screen.getByLabelText("Show heading"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("list", { name: "Project guide" });
  expect(screen.queryByRole("heading")).toBeNull();
  expect(editor.state.doc.firstChild.attrs).toMatchObject({
    heading: "Project guide",
    hideHeading: true,
    sortBy: "recent",
  });
  const hidden = editor.getHTML();

  fireEvent.click(settingsButton());
  expect(
    (screen.getByRole("textbox", { name: "Heading" }) as HTMLInputElement).value,
  ).toBe("Project guide");
  fireEvent.click(screen.getByLabelText("Show heading"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("heading", { name: "Project guide" });
  const visible = editor.getHTML();
  unmount();

  const readOnly = show(visible, { editable: false, rootSpaceId: "team" });
  expect(screen.getByRole("heading", { name: "Project guide" })).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Subpages settings" }),
  ).toBeNull();
  await act(async () => {
    readOnly.editor.commands.setContent(hidden);
  });
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.getByRole("list", { name: "Project guide" })).toBeTruthy();
  await act(async () => {
    readOnly.editor.commands.setContent(legacyBlock);
  });
  await screen.findByRole("heading", { name: "Pages" });
});

it("sorts from the settings and deletes the block from its header", () => {
  const { editor } = show(legacyBlock);
  fireEvent.click(settingsButton());
  fireEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
  expect(
    screen.getAllByRole("option").map((option) => option.textContent),
  ).toEqual(["Manual", "Title", "Last updated"]);
  fireEvent.click(screen.getByRole("option", { name: "Title" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(editor.state.doc.firstChild.attrs.sortBy).toBe("title-asc");

  fireEvent.click(
    screen.getByRole("button", { name: "Delete subpages block" }),
  );
  expect(editor.state.doc.firstChild.type.name).toBe("paragraph");
  expect(
    screen.queryByRole("button", { name: "Subpages settings" }),
  ).toBeNull();
});

it("discards drafts on cancellation and on a switch to read mode", () => {
  const { editor, store } = show(legacyBlock);
  fireEvent.click(settingsButton());
  fireEvent.change(screen.getByRole("textbox", { name: "Heading" }), {
    target: { value: "Draft" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(settingsButton());
  expect(
    (screen.getByRole("textbox", { name: "Heading" }) as HTMLInputElement).value,
  ).toBe("");
  fireEvent.click(screen.getByLabelText("Show heading"));
  function setEditable(editable: boolean) {
    editor.setEditable(editable, false);
    store.set(pageEditorBindingAtom, { editor, pageId: "host", editable });
  }
  act(() => setEditable(false));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Subpages settings" }),
  ).toBeNull();
  act(() => setEditable(true));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(settingsButton()).toBeTruthy();
  expect(editor.state.doc.firstChild.attrs).toMatchObject({
    heading: "",
    hideHeading: false,
  });
});

it.each(["/share/link/p/host", "/docs/team/host"])(
  "honors a hidden heading without exposing settings on %s",
  (path) => {
    show(
      '<div data-type="subpages" data-heading="Guide" data-hide-heading="true"></div>',
      { path },
    );
    expect(screen.getByRole("list", { name: "Guide" })).toBeTruthy();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Subpages settings" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Delete subpages block" }),
    ).toBeNull();
  },
);
