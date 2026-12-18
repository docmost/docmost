import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { v7 as uuid7 } from "uuid";
import { pastedNodes } from "@/features/editor/utils/pasted-nodes";
import {
  getEditorUploadTarget,
  uploadTargetKey,
} from "@/features/editor/utils/upload-target";

const CUT_STORAGE = "docmost-diagram-cut";
const CUT_ATTRIBUTE = "data-docmost-diagram-cut";
const DIAGRAM_ELEMENTS = 'div[data-type="drawio"], div[data-type="excalidraw"]';

type CutDiagram = {
  type: string;
  attachmentId?: string;
  draftId: string | null;
};

type DiagramCut = {
  owner: string;
  diagrams: Record<string, CutDiagram>;
};

// Keep a cut usable in the same tab if browser storage is unavailable.
let memoryCut: DiagramCut | null = null;

function storeCut(cut: DiagramCut | null) {
  memoryCut = cut;
  try {
    if (cut) localStorage.setItem(CUT_STORAGE, JSON.stringify(cut));
    else localStorage.removeItem(CUT_STORAGE);
    memoryCut = null;
  } catch {
    // Only the in-memory copy is available.
  }
}

function takeCut(owner: string, inserted: Map<number, Node>) {
  const tokens = [...inserted.values()]
    .map((node) => node.attrs.draftId)
    .filter(Boolean);
  if (!tokens.length) return;
  let cut = memoryCut;
  if (!cut) {
    try {
      cut = JSON.parse(localStorage.getItem(CUT_STORAGE));
    } catch {
      return;
    }
  }
  if (cut?.owner !== owner || !tokens.some((token) => cut.diagrams[token]))
    return;
  storeCut(null);
  return cut.diagrams;
}

function isDiagram(node: Node) {
  return node.type.name === "drawio" || node.type.name === "excalidraw";
}

export const DiagramClipboard = Extension.create({
  name: "diagramClipboard",

  addProseMirrorPlugins() {
    const editor = this.editor;
    let pasting = false;
    let moved = false;

    return [
      new Plugin({
        key: new PluginKey("diagramClipboard"),
        props: {
          handleDOMEvents: {
            cut(view, event) {
              const owner = uploadTargetKey(getEditorUploadTarget(editor));
              if (!view.editable || !event.clipboardData || !owner)
                return false;

              const slice = view.state.selection.content();
              const diagrams: CutDiagram[] = [];
              slice.content.descendants((node) => {
                if (isDiagram(node)) {
                  diagrams.push({
                    type: node.type.name,
                    attachmentId: node.attrs.attachmentId,
                    draftId:
                      node.attrs.draftId || node.attrs.attachmentId || null,
                  });
                }
              });
              if (!diagrams.some((diagram) => diagram.draftId)) return false;

              const { dom, text } = view.serializeForClipboard(slice);
              const transfers: DiagramCut["diagrams"] = {};
              dom
                .querySelectorAll(DIAGRAM_ELEMENTS)
                .forEach((element, index) => {
                  const token = uuid7();
                  element.setAttribute(CUT_ATTRIBUTE, token);
                  transfers[token] = diagrams[index];
                });
              event.clipboardData.clearData();
              event.clipboardData.setData("text/html", dom.innerHTML);
              event.clipboardData.setData("text/plain", text);
              storeCut({ owner, diagrams: transfers });
              event.preventDefault();
              view.dispatch(
                view.state.tr
                  .deleteSelection()
                  .scrollIntoView()
                  .setMeta("uiEvent", "cut"),
              );
              return true;
            },
          },
          transformPastedHTML(html) {
            pasting = true;
            queueMicrotask(() => {
              pasting = false;
            });
            if (!html.includes(CUT_ATTRIBUTE)) return html;
            const template = document.createElement("template");
            template.innerHTML = html;
            const marked = template.content.querySelectorAll(
              `div[${CUT_ATTRIBUTE}]`,
            );
            if (!marked.length) return html;
            // Carry the opaque tokens through parsing and table-cell duplication.
            marked.forEach((element) =>
              element.setAttribute(
                "draftId",
                element.getAttribute(CUT_ATTRIBUTE),
              ),
            );
            return template.innerHTML;
          },
          handleDrop(_view, _event, _slice, isMove) {
            moved = isMove;
            return false;
          },
        },
        appendTransaction(transactions, _oldState, state) {
          const event = transactions.find(
            (tr) =>
              tr.docChanged &&
              (pasting ||
                tr.getMeta("paste") ||
                tr.getMeta("uiEvent") === "drop"),
          );
          if (!event) return;
          pasting = false;
          const drop = event.getMeta("uiEvent") === "drop";
          if (drop && moved) return;

          const inserted = pastedNodes(
            event,
            transactions.slice(transactions.indexOf(event) + 1),
            state.doc,
            isDiagram,
          );
          if (!inserted.size) return;

          const owner = uploadTargetKey(getEditorUploadTarget(editor));
          const cut = !drop && owner ? takeCut(owner, inserted) : undefined;
          const inUse = new Set<string>();
          if (cut) {
            // Undo or another editor may already have restored the cut blocks.
            state.doc.descendants((node, pos) => {
              if (isDiagram(node) && !inserted.has(pos)) {
                inUse.add(
                  `${node.type.name}:${node.attrs.draftId || node.attrs.attachmentId}`,
                );
              }
            });
          }

          const tr = state.tr;
          for (const [pos, node] of inserted) {
            const source = cut?.[node.attrs.draftId];
            const key = source && `${source.type}:${source.draftId}`;
            const restore =
              source?.draftId &&
              source.type === node.type.name &&
              source.attachmentId === node.attrs.attachmentId &&
              !inUse.has(key);
            tr.setNodeAttribute(
              pos,
              "draftId",
              restore ? source.draftId : uuid7(),
            );
            if (restore) inUse.add(key);
          }
          return tr;
        },
      }),
    ];
  },
});
