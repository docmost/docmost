import {
  Footnote,
  FootnoteReference,
  Footnotes,
  getPageChildOrder,
  installPageChildOrder,
  setFootnoteOrder,
} from "@docmost/editor-ext";
import { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { Fragment, Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { yDocToProsemirrorJSON, yUndoPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { expect, it } from "vitest";
import { TiptapDocument } from "./document";

function mount(ydoc: Y.Doc) {
  installPageChildOrder(ydoc);
  return new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ document: false, undoRedo: false }),
      TiptapDocument,
      Footnote,
      FootnoteReference,
      Footnotes,
      Collaboration.configure({ document: ydoc }),
    ],
  });
}

function savedDefinitions(doc: Y.Doc, editor: Editor) {
  return editor.schema.nodeFromJSON(yDocToProsemirrorJSON(doc, "default"))
    .lastChild!.children;
}

function twoNotes() {
  const doc = new Y.Doc({ gc: false });
  const source = mount(doc);
  const cited = (id: string, number: string) => ({
    type: "paragraph",
    content: [
      {
        type: "footnoteReference",
        attrs: { "data-id": id, referenceNumber: number },
      },
    ],
  });
  const def = (id: string, number: string) => ({
    type: "footnote",
    attrs: { "data-id": id, id: `fn:${number}` },
    content: [{ type: "paragraph", content: [{ type: "text", text: id }] }],
  });
  source.commands.setContent({
    type: "doc",
    content: [
      cited("A", "1"),
      cited("B", "2"),
      { type: "footnotes", content: [def("A", "1"), def("B", "2")] },
    ],
  });
  source.destroy();
  return doc;
}

function moveFirstCitation(doc: Y.Doc) {
  const fragment = doc.getXmlFragment("default");
  const list = fragment.get(2) as Y.XmlElement;
  doc.transact(() => {
    const moved = (fragment.get(0) as Y.XmlElement).clone();
    fragment.delete(0, 1);
    fragment.insert(1, [moved]);
    const order: string[] = [];
    for (let i = 0; i < 2; i++) {
      const paragraph = fragment.get(i) as Y.XmlElement;
      const ref = paragraph.get(0) as Y.XmlElement;
      const key = ref.getAttribute("data-id")!;
      order.push(key);
      ref.setAttribute("referenceNumber", String(i + 1));
      const def = (list.toArray() as Y.XmlElement[]).find(
        (node) => node.getAttribute("data-id") === key,
      )!;
      def.setAttribute("id", `fn:${i + 1}`);
    }
    setFootnoteOrder(list, order);
  });
}

it("edits and undoes typing in the same live definition after a citation reorder and reload", () => {
  const seed = twoNotes();
  moveFirstCitation(seed);
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(seed));
  const editor = mount(peer);
  const savedList = peer.getXmlFragment("default").get(2) as Y.XmlElement;
  const originalB = (savedList.toArray() as Y.XmlElement[]).find(
    (child) => child.getAttribute("data-id") === "B",
  )!;
  const originalText = (originalB.get(0) as Y.XmlElement).get(0) as Y.XmlText;
  try {
    expect(
      savedDefinitions(peer, editor).map((node) => node.attrs["data-id"]),
    ).toEqual(["B", "A"]);
    expect(
      editor.state.doc.lastChild!.children.map((node) => node.textContent),
    ).toEqual(["B", "A"]);
    const start =
      editor.state.doc.content.size - editor.state.doc.lastChild!.nodeSize + 3;
    yUndoPluginKey.getState(editor.state)!.undoManager.stopCapturing();
    editor.commands.insertContentAt(start + 1, " updated");
    expect(originalText.toString()).toBe("B updated");
    expect(editor.commands.undo()).toBe(true);
    expect(originalText.toString()).toBe("B");
    expect(editor.commands.redo()).toBe(true);
    expect(originalText.toString()).toBe("B updated");
  } finally {
    editor.destroy();
    peer.destroy();
    seed.destroy();
  }
});

it("keeps an open editor's caret inside its original definition on a remote citation move", () => {
  const server = twoNotes();
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(server));
  const editor = mount(peer);
  try {
    const list = editor.state.doc.lastChild!;
    const position =
      editor.state.doc.content.size -
      list.nodeSize +
      list.child(0).nodeSize +
      3;
    editor.commands.setTextSelection(position);
    expect(editor.state.selection.$from.node(-1).attrs["data-id"]).toBe("B");
    moveFirstCitation(server);
    Y.applyUpdate(
      peer,
      Y.encodeStateAsUpdate(server, Y.encodeStateVector(peer)),
    );
    expect(
      editor.state.doc.lastChild!.children.map((node) => node.attrs["data-id"]),
    ).toEqual(["B", "A"]);
    expect(editor.state.selection.$from.node(-1).attrs["data-id"]).toBe("B");
    const physical = peer.getXmlFragment("default").get(2) as Y.XmlElement;
    expect((physical.get(0) as Y.XmlElement).getAttribute("data-id")).toBe("A");
    expect((physical.get(1) as Y.XmlElement).getAttribute("data-id")).toBe("B");
  } finally {
    editor.destroy();
    peer.destroy();
    server.destroy();
  }
});

it("reads the snapshot's definition order after a later reorder", () => {
  const doc = twoNotes();
  moveFirstCitation(doc);
  const snapshot = Y.snapshot(doc);
  const list = doc.getXmlFragment("default").get(2) as Y.XmlElement;
  moveFirstCitation(doc);
  const historical = getPageChildOrder(list, snapshot)!.children();
  expect(historical.map((node) => node.getAttribute("data-id"))).toEqual([
    "B",
    "A",
  ]);
  expect(
    getPageChildOrder(list)!
      .children()
      .map((node) => node.getAttribute("data-id")),
  ).toEqual(["A", "B"]);
  doc.destroy();
});

it("keeps a cited paragraph on its own citation when blocks are pasted before it", () => {
  const doc = twoNotes();
  moveFirstCitation(doc);
  const fragment = doc.getXmlFragment("default");
  const cited = fragment.get(0) as Y.XmlElement;
  const citation = cited.get(0) as Y.XmlElement;
  // Concurrent citation moves can leave an outdated number in storage.
  citation.setAttribute("referenceNumber", "2");
  const editor = mount(doc);
  try {
    expect(editor.state.doc.nodeAt(1)!.attrs.referenceNumber).toBe("1");
    const { paragraph } = editor.schema.nodes;
    const pasted = ["First", "Second"].map((text) =>
      paragraph.create(null, editor.schema.text(text)),
    );
    editor.view.dispatch(
      editor.state.tr.replace(1, 1, new Slice(Fragment.from(pasted), 1, 1)),
    );
    expect(fragment.get(1)).toBe(cited);
    expect(cited.get(cited.length - 1)).toBe(citation);
  } finally {
    editor.destroy();
    doc.destroy();
  }
});

it("adds and removes a citation on a reordered page without changing another definition's text", () => {
  const doc = twoNotes();
  moveFirstCitation(doc);
  const editor = mount(doc);
  const list = doc.getXmlFragment("default").get(2) as Y.XmlElement;
  const original = list.toArray();
  try {
    editor.commands.setTextSelection(1);
    expect(editor.commands.addFootnote()).toBe(true);
    const first = editor.state.doc.firstChild!.firstChild!;
    const createdId = first.attrs["data-id"];
    expect(
      editor.state.doc.lastChild!.children.map((node) => [
        node.attrs["data-id"],
        node.textContent,
      ]),
    ).toEqual([
      [createdId, ""],
      ["B", "B"],
      ["A", "A"],
    ]);
    expect(original.every((def) => list.toArray().includes(def))).toBe(true);
    editor.commands.deleteRange({ from: 1, to: 1 + first.nodeSize });
    expect(
      savedDefinitions(doc, editor).map((node) => [
        node.attrs["data-id"],
        node.textContent,
      ]),
    ).toEqual([
      ["B", "B"],
      ["A", "A"],
    ]);
    expect(list.toArray()).toEqual(original);
  } finally {
    editor.destroy();
    doc.destroy();
  }
});

it.each(["before", "after", "remove"])(
  "merges an offline citation %s with a reorder using the surviving references in both delivery orders",
  (operation) => {
    for (const serverFirst of [false, true]) {
      const base = twoNotes();
      const copy = () => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(base));
        installPageChildOrder(doc);
        return doc;
      };
      const server = copy(),
        peer = copy();
      server.clientID = serverFirst ? 31 : 17;
      peer.clientID = serverFirst ? 17 : 31;
      const editor = mount(peer);
      moveFirstCitation(server);
      const b = editor.state.doc.child(1);
      const at = editor.state.doc.child(0).nodeSize + 1;
      let ids: string[];
      if (operation === "remove") {
        editor.commands.deleteRange({
          from: at,
          to: at + b.firstChild!.nodeSize,
        });
        ids = ["A"];
      } else {
        editor.commands.setTextSelection(
          operation === "before" ? at : at + b.firstChild!.nodeSize,
        );
        editor.commands.addFootnote();
        const fresh = editor.state.doc.lastChild!.children.find(
          (node) => !["A", "B"].includes(node.attrs["data-id"]),
        )!;
        const key = fresh.attrs["data-id"];
        let start = 0;
        editor.state.doc.descendants((node, pos) => {
          if (node === fresh) start = pos + 2;
        });
        editor.commands.insertContentAt(start, "Offline");
        ids = operation === "before" ? [key, "B", "A"] : ["B", key, "A"];
      }
      const expectNotes = (doc: Editor["state"]["doc"]) => {
        const refs: string[][] = [];
        doc.descendants((node) => {
          if (node.type.name === "footnoteReference")
            refs.push([node.attrs["data-id"], node.attrs.referenceNumber]);
        });
        expect(refs).toEqual(ids.map((key, i) => [key, String(i + 1)]));
        expect(
          doc.lastChild!.children.map((node) => [
            node.attrs["data-id"],
            node.attrs.id,
            node.textContent,
          ]),
        ).toEqual(
          ids.map((key, i) => [
            key,
            `fn:${i + 1}`,
            ["A", "B"].includes(key) ? key : "Offline",
          ]),
        );
      };
      const clock = Y.encodeStateVector(base);
      const updates = [server, peer].map((doc) =>
        Y.encodeStateAsUpdate(doc, clock),
      );
      for (const sequence of [updates, [...updates].reverse()]) {
        const merged = copy();
        sequence.forEach((update) => Y.applyUpdate(merged, update));
        const before = Y.encodeStateAsUpdate(merged);
        expectNotes(
          editor.schema.nodeFromJSON(yDocToProsemirrorJSON(merged, "default")),
        );
        expect(Y.encodeStateAsUpdate(merged)).toEqual(before);
        const reopened = mount(merged);
        expectNotes(reopened.state.doc);
        reopened.destroy();
        merged.destroy();
      }
      Y.applyUpdate(peer, updates[0]);
      expectNotes(editor.state.doc);
      let definitionStart = 0;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "footnote" && node.attrs["data-id"] === "A")
          definitionStart = pos + 2;
      });
      editor.commands.insertContentAt(definitionStart, "Edited ");
      expect(
        savedDefinitions(peer, editor).find(
          (node) => node.attrs["data-id"] === "A",
        )?.textContent,
      ).toBe("Edited A");
      editor.destroy();
      [base, server, peer].forEach((doc) => doc.destroy());
    }
  },
);
