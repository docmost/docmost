import type { Editor } from "@tiptap/core";
import type { NestedOptions } from "@tiptap/extension-drag-handle";
import { NodeSelection } from "@tiptap/pm/state";
import { type Block, isCurrentBlock } from "./block-actions";

const structuralNodes = new Set([
  "tab", "tabLabel", "tabPanel", "detailsSummary", "detailsContent",
  "column", "footnotes", "footnote",
]);

export const nestedOptions: NestedOptions = {
  edgeDetection: "none",
  rules: [{
    id: "docmost-blocks",
    evaluate({ node, parent, $pos, depth, isFirst }) {
      if (structuralNodes.has(node.type.name)) return 1000;
      for (let d = 1; d < depth; d++) {
        if (["table", "footnotes"].includes($pos.node(d).type.name)) return 1000;
      }
      if (isFirst && ["blockquote", "callout"].includes(parent?.type.name) && node.isTextblock) {
        return 1000;
      }
      return 0;
    },
  }],
};

function scrollAtEdge(event: DragEvent) {
  if (!event.clientY) return;
  if (event.clientY < 100) window.scrollBy(0, -30);
  else if (window.innerHeight - event.clientY < 100) window.scrollBy(0, 30);
}

// Tiptap would clone every descendant and copy every computed style on these
// node views. Use their existing preview or the browser's native snapshot.
const nativePreviews = new Set([
  "table", "tabs", "base", "columns", "transclusionSource", "transclusionReference",
]);

export function startBlockDrag(editor: Editor, block: Block | null, event: DragEvent) {
  if (!block || !isCurrentBlock(editor, block) || !event.dataTransfer) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  const view = editor.view;
  event.dataTransfer.effectAllowed = "move";

  document.addEventListener("dragover", scrollAtEdge, true);
  document.addEventListener("dragend", () => {
    document.removeEventListener("dragover", scrollAtEdge, true);
    if (!editor.isDestroyed) view.dragging = null;
  }, { once: true });

  const { node, pos } = block;
  const { from, to } = view.state.selection;
  const end = pos + node.nodeSize;
  if ((from < pos && to > pos) || (from < end && to > end)) return;
  if (!node.isAtom && !nativePreviews.has(node.type.name)) return;
  const element = view.nodeDOM(pos);
  if (!(element instanceof HTMLElement)) return;
  const template = ["tabs", "base", "transclusionReference"].includes(node.type.name)
    ? element.querySelector<HTMLElement>("[data-drag-preview]")
    : null;
  const selection = NodeSelection.create(view.state.doc, block.pos);
  view.dispatch(view.state.tr.setSelection(selection));
  // ProseMirror uses the original node even if the selection changes mid-drag.
  const dragging = { slice: selection.content(), move: true, node: selection };
  view.dragging = dragging;
  const { dom, text } = view.serializeForClipboard(dragging.slice);
  event.dataTransfer.clearData();
  event.dataTransfer.setData("text/html", dom.innerHTML);
  event.dataTransfer.setData("text/plain", text);
  if (template?.hidden) {
    const preview = template.cloneNode(true) as HTMLElement;
    preview.hidden = false;
    Object.assign(preview.style, { position: "fixed", top: "0", left: "-10000px" });
    document.body.appendChild(preview);
    event.dataTransfer.setDragImage(preview, 0, 0);
    document.addEventListener("dragend", () => preview.remove(), { once: true });
  } else {
    // A synced reference's floating toolbar extends over the previous block.
    // Capture just its live body, without cloning the nested editor.
    event.dataTransfer.setDragImage(template ?? element, 0, 0);
  }
}

export function blockRect(editor: Editor, block: Block, compact: boolean, dir: "ltr" | "rtl") {
  if (editor.isDestroyed) return new DOMRect();
  const element = editor.view.nodeDOM(block.pos);
  if (!(element instanceof HTMLElement)) return new DOMRect();
  const rect = element.getBoundingClientRect();
  const firstLine = ["callout", "blockquote", "details"].includes(block.node.type.name)
    ? editor.view.nodeDOM(block.pos + 1)
    : element;
  const line = firstLine instanceof HTMLElement ? firstLine : element;
  const style = getComputedStyle(line);
  const lineHeight = parseFloat(style.lineHeight) || 24;
  const height = compact ? 32 : 24;
  const anchor = block.node.type.name === "listItem" ? element.parentElement.getBoundingClientRect() : rect;
  const offset = block.node.type.name === "table" && !compact ? 18 : 0;
  const gutter = compact ? 32 : 48;
  const edge = dir === "rtl"
    ? Math.min(anchor.right + offset, document.documentElement.clientWidth - gutter)
    : Math.max(anchor.left - offset, gutter);
  const lineTop = line === element ? rect.top : line.getBoundingClientRect().top;
  const top = lineTop + parseFloat(style.paddingTop || "0") + (lineHeight - height) / 2;
  return new DOMRect(edge, top, 0, rect.height);
}
