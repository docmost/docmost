import { MantineProvider } from "@mantine/core";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Color, Highlight, Tab, TabLabel, TabPanel, Tabs } from "@docmost/editor-ext";
import { BlockDrop } from "../../extensions/drag-handle";
import { BlockHandle } from "./block-handle";
import { blockAt } from "./block-actions";
import { applyBlockColor, canColorBlock } from "./block-colors";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

let editor: Editor;
let phone = false;

beforeEach(() => {
  phone = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("48em"),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Element.prototype.scrollIntoView = () => {};
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit.configure({ trailingNode: false }), TextStyle, Color,
      Highlight.configure({ multicolor: true }), Tabs, Tab, TabLabel, TabPanel, BlockDrop,
    ],
    content: "<p>One</p><p>Two</p>",
  });
  for (const [index, child] of Array.from(editor.view.dom.children).entries()) {
    child.getBoundingClientRect = () => new DOMRect(32, 100 + index * 40, 280, 30);
  }
  editor.view.posAtCoords = ({ top }) => top < 140
    ? { inside: 0, pos: 1 }
    : { inside: 5, pos: 6 };
});

afterEach(() => {
  cleanup();
  editor.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount() {
  const rendered = render(
    <MantineProvider env="test">
      <BlockHandle editor={editor} />
    </MantineProvider>,
  );
  await act(async () => {
    if (phone) fireEvent(editor.view.dom, pointer("pointerup", 112));
    else fireEvent.mouseMove(editor.view.dom, { clientX: 50, clientY: 112 });
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  return {
    ...rendered,
    grip: screen.getByRole("button", { name: "Block actions" }),
    insert: screen.getByRole("button", { name: "Add block below" }),
  };
}

function pointer(type: string, clientY: number) {
  return Object.assign(new MouseEvent(type, { bubbles: true, clientX: 12, clientY }), {
    isPrimary: true, pointerType: "touch", pointerId: 1,
  });
}

it("locks an action to the highlighted block and closes on a remote replacement", async () => {
  const { grip } = await mount();
  fireEvent.click(grip);
  expect(screen.getByRole("menuitem", { name: "Move up" }).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("menuitem", { name: "Ask AI" })).toBeNull();
  expect(editor.view.dom.querySelector(".block-menu-target")?.textContent).toBe("One");
  act(() => { editor.commands.insertContentAt(0, "<p>New</p>"); });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(editor.view.dom.querySelector(".block-menu-target")).toBeNull();
  expect(editor.state.doc.textContent).toBe("NewOneTwo");
});

it("supports keyboard navigation and Escape without an actions search field", async () => {
  const { grip } = await mount();
  fireEvent.click(grip);
  const menu = screen.getByRole("menu");
  expect(screen.queryByRole("searchbox")).toBeNull();
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect(document.activeElement).toBe(within(menu).getAllByRole("menuitem")[0]);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});

it("cancels insertion without creating an empty paragraph", async () => {
  const { insert } = await mount();
  const doc = editor.state.doc;
  fireEvent.click(insert);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Search blocks" }), { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(editor.state.doc).toBe(doc);
});

it("switches directly between both controls without losing the block", async () => {
  const { grip, insert } = await mount();
  fireEvent.click(grip);
  for (const button of [insert, grip]) {
    fireEvent.mouseDown(button);
    fireEvent.mouseUp(button);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(editor.view.dom.querySelector(".block-menu-target")?.textContent).toBe("One");
  }
});

function menuContent(name: "grip" | "insert") {
  return name === "grip" ? screen.getByRole("menu") : screen.getByRole("textbox", { name: "Search blocks" });
}

it.each(["grip", "insert"] as const)(
  "dismisses the %s when a synced reference stops mouse events",
  async (name) => {
    const controls = await mount();
    const doc = editor.state.doc;
    fireEvent.click(controls[name]);
    const content = menuContent(name);
    fireEvent.mouseDown(content);
    expect(editor.view.dom.querySelector(".block-menu-target")).toBeTruthy();

    // TransclusionContent isolates the read-only editor so its text stays selectable.
    const reference = document.createElement("div");
    const paragraph = document.createElement("p");
    reference.append(paragraph);
    document.body.append(reference);
    reference.addEventListener("mousedown", (event) => event.stopPropagation());
    expect(fireEvent.mouseDown(paragraph)).toBe(true);
    expect(content.isConnected).toBe(false);
    expect(editor.view.dom.querySelector(".block-menu-target")).toBeNull();
    expect(editor.state.doc).toBe(doc);
  },
);

it.each(["grip", "insert"] as const)(
  "dismisses the %s when focus moves into an iframe without a parent mouse event",
  async (name) => {
    const controls = await mount();
    const doc = editor.state.doc;
    const frame = document.body.appendChild(document.createElement("iframe"));
    fireEvent.click(controls[name]);
    const content = menuContent(name);
    await waitFor(() => expect(content.contains(document.activeElement)).toBe(true));
    expect(editor.view.dom.querySelector(".block-menu-target")).toBeTruthy();

    await act(async () => {
      fireEvent.blur(window);
      frame.focus();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });

    expect(controls[name].getAttribute("aria-expanded")).toBe("false");
    expect(editor.view.dom.querySelector(".block-menu-target")).toBeNull();
    expect(document.activeElement).toBe(frame);
    expect(editor.state.doc).toBe(doc);
  },
);

it("keeps the actions menu open on window blur without iframe focus", async () => {
  const { grip } = await mount();
  fireEvent.click(grip);
  await act(async () => {
    fireEvent.blur(window);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  expect(grip.getAttribute("aria-expanded")).toBe("true");
});

it("keeps the active choice enabled and checked in the phone submenu", async () => {
  phone = true;
  const { grip } = await mount();
  fireEvent.click(grip);
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "Turn into" }));
  const current = screen.getByRole("menuitem", { name: "Text" });
  expect(current.getAttribute("aria-current")).toBe("true");
  expect(current.hasAttribute("disabled")).toBe(false);
  expect(current.querySelectorAll("svg")).toHaveLength(2);
  fireEvent.click(screen.getByRole("menuitem", { name: "Heading 2" }));
  expect(editor.state.doc.firstChild!.attrs.level).toBe(2);
  expect(editor.state.doc.lastChild!.type.name).toBe("paragraph");
});

it.each([false, true])("opens Colors and applies it to the hovered block (phone %s)", async (compact) => {
  phone = compact;
  editor.commands.setTextSelection(7);
  const { grip } = await mount();
  fireEvent.click(grip);
  fireEvent.click(screen.getByRole("menuitem", { name: "Colors" }));
  const grid = within(await screen.findByRole("group", { name: "Text color" }));
  expect(grid.getByRole("button", { name: "Default" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(grid.getByRole("button", { name: "Blue" }));
  expect(editor.state.doc.firstChild!.firstChild!.marks[0].attrs.color).toBe("#2563EB");
  expect(editor.state.doc.lastChild!.firstChild!.marks).toEqual([]);
  expect(editor.state.selection.from).toBe(7);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("colors nested text and removes both colors without changing other marks or siblings", () => {
  editor.commands.setContent("<blockquote><p><strong>One</strong></p><p>Two</p></blockquote><p>Three</p>");
  const first = () => blockAt(editor, 0)!;
  const previous = first();
  applyBlockColor(editor, first(), { kind: "highlight", name: "Yellow", color: "#faf594" });
  applyBlockColor(editor, first(), { kind: "text", name: "Red", color: "#E00000" });
  applyBlockColor(editor, previous, { kind: "remove" });
  expect(editor.view.dom.querySelectorAll('blockquote [data-highlight-color-name="yellow"]')).toHaveLength(2);
  expect(editor.view.dom.querySelectorAll('blockquote [data-text-color="#E00000"]')).toHaveLength(2);
  expect(editor.state.doc.lastChild!.firstChild!.marks).toEqual([]);
  applyBlockColor(editor, first(), { kind: "remove" });
  expect(editor.getHTML()).toBe("<blockquote><p><strong>One</strong></p><p>Two</p></blockquote><p>Three</p>");
});

it("uses stored marks on an empty line and excludes code and atomic blocks", () => {
  editor.commands.setContent("<pre><code>code</code></pre><hr><p></p>");
  const code = editor.state.doc.firstChild!;
  expect(canColorBlock(editor, blockAt(editor, 0)!)).toBe(false);
  expect(canColorBlock(editor, blockAt(editor, code.nodeSize)!)).toBe(false);
  const empty = blockAt(editor, code.nodeSize + 1)!;
  applyBlockColor(editor, empty, { kind: "text", name: "Blue", color: "#2563EB" });
  editor.commands.insertContent("New");
  expect(editor.state.doc.lastChild!.firstChild!.marks[0].attrs.color).toBe("#2563EB");
  expect(editor.state.doc.firstChild!.eq(code)).toBe(true);
});

it("reorders on a touch drag and consumes the trailing synthetic click", async () => {
  phone = true;
  const { grip } = await mount();
  grip.setPointerCapture = vi.fn();
  fireEvent(grip, pointer("pointerdown", 112));
  fireEvent(grip, pointer("pointermove", 161));
  expect(document.querySelector(".block-drop-indicator")).toBeTruthy();
  fireEvent(grip, pointer("pointerup", 161));
  fireEvent.click(grip);
  expect(editor.state.doc.textContent).toBe("TwoOne");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.querySelector(".block-drop-indicator")).toBeNull();
});

it.each(["grip", "insert"] as const)("hides the %s tooltip on press, before release", async (name) => {
  const controls = await mount();
  const button = controls[name];
  fireEvent.mouseEnter(button);
  await screen.findByRole("tooltip");
  fireEvent.pointerDown(button, { pointerType: "mouse" });
  expect(screen.queryByRole("tooltip")).toBeNull();
});
