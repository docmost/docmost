import type { Editor } from "@tiptap/core";
import { type Block, isCurrentBlock, moveBlockTo } from "./block-actions";

// A touch drag reorders siblings. Resolve the direct child even when the finger
// is over a paragraph inside a list, a table cell, or another nested block.
export function touchTarget(editor: Editor, block: Block, x: number, y: number) {
  if (!isCurrentBlock(editor, block)) return null;
  const { view } = editor;
  const { doc } = view.state;
  const $from = doc.resolve(block.pos);
  const source = view.nodeDOM(block.pos);
  if (!(source instanceof HTMLElement)) return null;
  const bounds = source.getBoundingClientRect();
  const hit = view.posAtCoords({
    left: Math.max(bounds.left + 1, Math.min(x, bounds.right - 1)),
    top: y,
  });
  if (!hit) return null;
  const $hit = doc.resolve(hit.pos);
  const depth = $from.depth;
  if ($hit.depth < depth || $hit.start(depth) !== $from.start()) return null;

  const pos = $hit.depth > depth ? $hit.before(depth + 1) : hit.inside;
  if (pos < 0 || !doc.resolve(pos).sameParent($from)) return null;
  const node = doc.nodeAt(pos);
  const element = view.nodeDOM(pos);
  if (!node || !(element instanceof HTMLElement)) return null;
  const rect = element.getBoundingClientRect();
  const after = y > rect.top + rect.height / 2 && node.type.name !== "footnotes";
  const boundary = after ? pos + node.nodeSize : pos;
  if (boundary === block.pos || boundary === block.pos + block.node.nodeSize) return null;
  return { boundary, left: rect.left, top: after ? rect.bottom : rect.top, width: rect.width };
}

export function startTouchDrag(
  editor: Editor,
  block: Block,
  grip: HTMLElement,
  start: PointerEvent,
  onDrag: () => void,
  onEnd: () => void,
) {
  const indicator = document.createElement("div");
  indicator.className = "block-drop-indicator";
  let pointer = start;
  let frame = 0;

  function render() {
    frame = 0;
    const { clientX, clientY } = pointer;
    const target = touchTarget(editor, block, clientX, clientY);
    indicator.hidden = !target;
    if (target) {
      indicator.style.transform = `translate(${target.left}px, ${target.top}px)`;
      indicator.style.width = `${target.width}px`;
    }
    const dy = clientY < 64 ? -12 : clientY > window.innerHeight - 64 ? 12 : 0;
    if (dy) {
      window.scrollBy(0, dy);
      frame = requestAnimationFrame(render);
    }
  }

  function move(event: PointerEvent) {
    if (event.pointerId !== start.pointerId) return;
    if (!indicator.isConnected) {
      if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 6) return;
      onDrag();
      document.body.appendChild(indicator);
    }
    pointer = event;
    if (!frame) frame = requestAnimationFrame(render);
  }

  function finish(event?: PointerEvent) {
    if (event && event.pointerId !== start.pointerId) return;
    cancelAnimationFrame(frame);
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", finish);
    grip.removeEventListener("pointercancel", finish);
    grip.removeEventListener("lostpointercapture", finish);
    const dragged = indicator.isConnected;
    indicator.remove();
    if (dragged && event?.type === "pointerup") {
      const target = touchTarget(editor, block, event.clientX, event.clientY);
      if (target) moveBlockTo(editor, block, target.boundary);
    }
    onEnd();
  }

  grip.setPointerCapture(start.pointerId);
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", finish);
  grip.addEventListener("pointercancel", finish);
  grip.addEventListener("lostpointercapture", finish);
  return finish;
}
