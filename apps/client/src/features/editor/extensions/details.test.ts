import {
  Details,
  DetailsContent,
  DetailsSummary,
  SearchAndReplace,
  TrailingNode,
} from "@docmost/editor-ext";
import { Editor, Node, type JSONContent } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { TextSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TiptapDocument } from "./document";

const AtomBlock = Node.create({
  name: "atomBlock",
  group: "block",
  atom: true,
  renderHTML() {
    return ["div", { "data-atom-block": "" }];
  },
});
const Footnotes = Node.create({
  name: "footnotes",
  content: "paragraph*",
  renderHTML: () => ["ol", 0],
});

const text = (value: string) =>
  value ? [{ type: "text", text: value }] : undefined;
const paragraph = (value = ""): JSONContent => ({
  type: "paragraph",
  content: text(value),
});
const atom: JSONContent = { type: "atomBlock" };
const toggle = (
  open: boolean,
  title: string,
  ...content: JSONContent[]
): JSONContent => ({
  type: "details",
  attrs: { open },
  content: [
    { type: "detailsSummary", content: text(title) },
    { type: "detailsContent", content },
  ],
});

const editors: Editor[] = [];
const docs: Y.Doc[] = [];

// jsdom has no layout: every block is one line, so only its edges end it
function mockLineEdges(editor: Editor) {
  vi.spyOn(editor.view, "endOfTextblock").mockImplementation((dir) => {
    const { $head } = editor.state.selection;
    if (dir === "up" || dir === "down") return true;
    if (dir === "left" || dir === "backward") return $head.parentOffset === 0;
    return $head.parentOffset === $head.parent.content.size;
  });
  // nor coordinates, so arrow keys read the text direction from styles, as Chrome does
  vi.spyOn(editor.view, "coordsAtPos").mockReturnValue({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  });
}

function createEditor(content: JSONContent[], { editable = true } = {}) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    editable,
    extensions: [
      StarterKit.configure({ trailingNode: false }),
      Details,
      DetailsSummary,
      DetailsContent,
      SearchAndReplace,
      AtomBlock,
    ],
    content: { type: "doc", content },
  });
  editors.push(editor);
  mockLineEdges(editor);
  return editor;
}

// the page editor: shared doc, and a local trailing line instead of a paragraph
function createCollabEditor(content: JSONContent[] | null, doc = new Y.Doc()) {
  if (!docs.includes(doc)) docs.push(doc);
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: [
      TiptapDocument,
      StarterKit.configure({
        document: false,
        trailingNode: false,
        undoRedo: false,
      }),
      Footnotes,
      Details,
      DetailsSummary,
      DetailsContent,
      Collaboration.configure({ document: doc }),
      TrailingNode,
    ],
  });
  editors.push(editor);
  if (content) editor.commands.setContent({ type: "doc", content });
  mockLineEdges(editor);
  return editor;
}

const keyCodes = {
  Backspace: 8,
  Enter: 13,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
};

function press(editor: Editor, key: keyof typeof keyCodes) {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      keyCode: keyCodes[key],
      bubbles: true,
      cancelable: true,
    }),
  );
}

// position just after the text of the first textblock holding exactly this text
function endOf(editor: Editor, value: string) {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isTextblock && node.textContent === value) {
      found = pos + 1 + node.content.size;
    }
    return found < 0;
  });
  if (found < 0) throw new Error(`no block holds "${value}"`);
  return found;
}

function caretAtEnd(editor: Editor, value: string) {
  editor.commands.setTextSelection(endOf(editor, value));
}

// the block holding the cursor, and where in it the cursor is
function caret(editor: Editor) {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.empty) {
    return selection.constructor.name;
  }
  const { $head } = selection;
  return `${$head.parent.type.name} "${$head.parent.textContent}" @${$head.parentOffset}`;
}

const toggleDom = (editor: Editor, index = 0) =>
  editor.view.dom.querySelectorAll<HTMLElement>('[data-type="details"]')[
    index
  ];

afterEach(() => {
  vi.restoreAllMocks();
  editors.splice(0).forEach((editor) => editor.destroy());
  docs.splice(0).forEach((doc) => doc.destroy());
  document.body.replaceChildren();
});

describe("Enter in a toggle title", () => {
  it("adds an empty line after a closed toggle and keeps it closed", () => {
    const editor = createEditor([
      toggle(false, "Title", paragraph("hidden")),
      paragraph("after"),
    ]);
    caretAtEnd(editor, "Title");

    press(editor, "Enter");

    expect(editor.getJSON().content).toEqual([
      toggle(false, "Title", paragraph("hidden")),
      paragraph(),
      paragraph("after"),
    ]);
    expect(caret(editor)).toBe('paragraph "" @0');
    expect(editor.state.selection.$head.depth).toBe(1);
  });

  it("adds the first body line in an open toggle, read from the doc rather than layout", () => {
    const editor = createEditor([
      toggle(true, "Title", paragraph("body")),
      paragraph("after"),
    ]);
    caretAtEnd(editor, "Title");

    press(editor, "Enter");

    expect(editor.getJSON().content).toEqual([
      toggle(true, "Title", paragraph(), paragraph("body")),
      paragraph("after"),
    ]);
    expect(caret(editor)).toBe('paragraph "" @0');
    expect(editor.state.selection.$head.parent).toBe(
      editor.state.doc.firstChild.lastChild.firstChild,
    );
  });

  it.each([
    [
      "the last block of the doc",
      [paragraph("before"), toggle(false, "Title", paragraph("hidden"))],
      [
        paragraph("before"),
        toggle(false, "Title", paragraph("hidden")),
        paragraph(),
      ],
    ],
    [
      "in a list item",
      [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                paragraph("item"),
                toggle(false, "Title", paragraph("hidden")),
              ],
            },
          ],
        },
      ],
      [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                paragraph("item"),
                toggle(false, "Title", paragraph("hidden")),
                paragraph(),
              ],
            },
          ],
        },
      ],
    ],
    [
      "in an open toggle",
      [toggle(true, "Outer", toggle(false, "Title", paragraph("hidden")))],
      [
        toggle(
          true,
          "Outer",
          toggle(false, "Title", paragraph("hidden")),
          paragraph(),
        ),
      ],
    ],
  ])(
    "adds the line right after a closed toggle %s",
    (_, content: JSONContent[], expected: JSONContent[]) => {
      const editor = createEditor(content);
      caretAtEnd(editor, "Title");

      press(editor, "Enter");

      expect(editor.getJSON().content).toEqual(expected);
      expect(caret(editor)).toBe('paragraph "" @0');
    },
  );

  it("adds a body line while find shows a closed toggle's body, and leaves it when find closes", () => {
    const editor = createEditor([
      toggle(false, "Title", paragraph("needle")),
      paragraph("after"),
    ]);
    editor.commands.setSearchTerms(["needle"]);
    caretAtEnd(editor, "Title");

    press(editor, "Enter");

    expect(editor.getJSON().content[0]).toEqual(
      toggle(false, "Title", paragraph(), paragraph("needle")),
    );
    expect(caret(editor)).toBe('paragraph "" @0');

    editor.commands.setSearchTerms([""]);

    expect(caret(editor)).toBe('detailsSummary "Title" @5');
  });

  it("leaves Enter in a stray title outside a toggle to the default commands", () => {
    const content = [
      { type: "detailsSummary", content: text("Stray") },
      paragraph("after"),
    ];
    const editor = createEditor(content);
    caretAtEnd(editor, "Stray");

    expect(() => editor.commands.keyboardShortcut("Enter")).not.toThrow();
    // they don't split an isolating title
    expect(editor.getJSON().content).toEqual(content);
  });
});

describe("cursor next to a closed toggle", () => {
  it("Backspace on the empty line below leaves the cursor at the title end, where Enter works", () => {
    const editor = createEditor([
      toggle(false, "Title", paragraph("hidden")),
      paragraph(),
      paragraph("after"),
    ]);
    editor.commands.setTextSelection(endOf(editor, "hidden") + 4);
    expect(caret(editor)).toBe('paragraph "" @0');

    press(editor, "Backspace");

    expect(caret(editor)).toBe('detailsSummary "Title" @5');
    expect(editor.getJSON().content).toEqual([
      toggle(false, "Title", paragraph("hidden")),
      paragraph("after"),
    ]);

    press(editor, "Enter");

    expect(editor.getJSON().content).toEqual([
      toggle(false, "Title", paragraph("hidden")),
      paragraph(),
      paragraph("after"),
    ]);
    expect(caret(editor)).toBe('paragraph "" @0');
  });

  it.each(["ArrowUp", "ArrowLeft"] as const)(
    "%s from below stops at the title, not in a body that ends without text",
    (key) => {
      const editor = createEditor([
        toggle(false, "Title", paragraph("hidden"), atom),
        paragraph("after"),
      ]);
      editor.commands.setTextSelection(endOf(editor, "after") - 5);

      press(editor, key);

      expect(caret(editor)).toBe('detailsSummary "Title" @5');
    },
  );

  it.each(["ArrowDown", "ArrowRight"] as const)(
    "%s from the title steps over a body that starts without text",
    (key) => {
      const editor = createEditor([
        toggle(false, "Title", atom, paragraph("hidden")),
        paragraph("after"),
      ]);
      caretAtEnd(editor, "Title");

      press(editor, key);

      expect(caret(editor)).toBe('paragraph "after" @0');
    },
  );

  it("closing the toggle moves the cursor out of its body", () => {
    const editor = createEditor([
      toggle(true, "Title", paragraph("body")),
      paragraph("after"),
    ]);
    caretAtEnd(editor, "body");

    toggleDom(editor)
      .querySelector<HTMLElement>('[data-type="detailsButton"]')
      .click();

    expect(editor.state.doc.firstChild.attrs.open).toBe(false);
    expect(toggleDom(editor).hasAttribute("open")).toBe(false);
    expect(caret(editor)).toBe('detailsSummary "Title" @5');

    // a collaborator or undo closes it the same way, with a plain transaction
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(0, undefined, { open: true }),
    );
    caretAtEnd(editor, "body");
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(0, undefined, { open: false }),
    );

    expect(caret(editor)).toBe('detailsSummary "Title" @5');
  });

  it("leaves the selection alone while viewing", () => {
    const editor = createEditor(
      [toggle(false, "Title", paragraph("hidden")), paragraph("after")],
      { editable: false },
    );

    caretAtEnd(editor, "hidden");

    expect(caret(editor)).toBe('paragraph "hidden" @6');
  });
});

describe("toggle view", () => {
  it("shows the doc's open state once a viewing editor starts editing, so the chevron works", () => {
    const editor = createEditor([toggle(true, "Title", paragraph("body"))], {
      editable: false,
    });
    expect(toggleDom(editor).hasAttribute("open")).toBe(false);

    editor.setEditable(true);

    expect(toggleDom(editor).hasAttribute("open")).toBe(true);

    toggleDom(editor)
      .querySelector<HTMLElement>('[data-type="detailsButton"]')
      .click();

    expect(editor.state.doc.firstChild.attrs.open).toBe(false);
    expect(toggleDom(editor).hasAttribute("open")).toBe(false);
  });

  it("marks only the innermost toggle holding the cursor, and none while viewing", () => {
    const editor = createEditor([
      toggle(true, "Outer", toggle(true, "Inner", paragraph("body"))),
      paragraph("after"),
    ]);
    const marked = () =>
      [...editor.view.dom.querySelectorAll('[data-type="details"]')].map(
        (element) => element.classList.contains("has-focus"),
      );

    caretAtEnd(editor, "body");
    expect(marked()).toEqual([false, true]);

    caretAtEnd(editor, "Outer");
    expect(marked()).toEqual([true, false]);

    caretAtEnd(editor, "after");
    expect(marked()).toEqual([false, false]);

    caretAtEnd(editor, "body");
    editor.setEditable(false);
    expect(marked()).toEqual([false, false]);
  });
});

describe("closed toggle at the end of a shared doc", () => {
  it.each(["ArrowDown", "ArrowRight"] as const)(
    "%s from its title reaches the trailing line",
    (key) => {
      const editor = createCollabEditor([
        paragraph("before"),
        toggle(false, "Title", paragraph("hidden")),
      ]);
      caretAtEnd(editor, "Title");

      press(editor, key);

      expect(editor.state.selection).toBeInstanceOf(GapCursor);
      expect(editor.state.selection.from).toBe(editor.state.doc.content.size);
      expect(editor.getJSON().content).toHaveLength(2);

      press(editor, "Enter");

      expect(editor.getJSON().content).toEqual([
        paragraph("before"),
        toggle(false, "Title", paragraph("hidden")),
        paragraph(),
      ]);
    },
  );
});

describe("cursor between a toggle's parts", () => {
  it("moves to the title start when opening a shared doc that starts with a toggle", () => {
    const doc = new Y.Doc();
    createCollabEditor(
      [toggle(true, "Title", paragraph("body")), paragraph("after")],
      doc,
    );

    // a second editor loads the doc the way opening the page does
    const editor = createCollabEditor(null, doc);

    expect(caret(editor)).toBe('detailsSummary "Title" @0');
  });

  it("moves into the body, so Backspace there keeps the title", () => {
    const editor = createEditor([
      toggle(true, "Title", paragraph("body")),
      paragraph("after"),
    ]);

    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, endOf(editor, "Title") + 1),
      ),
    );
    expect(caret(editor)).toBe('paragraph "body" @0');

    press(editor, "Backspace");

    expect(editor.getJSON().content).toEqual([
      toggle(true, "Title", paragraph("body")),
      paragraph("after"),
    ]);
  });

  it.each(["ArrowDown", "ArrowRight"] as const)(
    "%s from a title finds no gap cursor before a toggle that starts its body",
    (key) => {
      const editor = createEditor([
        toggle(true, "Outer", toggle(true, "Inner", paragraph("body"))),
        paragraph("after"),
      ]);
      caretAtEnd(editor, "Outer");

      press(editor, key);

      expect(editor.state.selection).not.toBeInstanceOf(GapCursor);
    },
  );
});
