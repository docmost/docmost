import { Extension, isiOS, isMacOS } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Fragment, Slice, type Node, type ResolvedPos } from "@tiptap/pm/model";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { isListItem, moveBlockTo } from "../components/block-handle/block-actions";
import { hasTabsBlock } from "@docmost/editor-ext";

function getDirectTarget($pos: ResolvedPos, ancestorDepth: number) {
  const ancestor = $pos.node(ancestorDepth);

  if (ancestor.childCount === 0) return null;

  if ($pos.depth > ancestorDepth) {
    const childDepth = ancestorDepth + 1;
    return {
      pos: $pos.before(childDepth),
      node: $pos.node(childDepth),
    };
  }

  const index = $pos.index(ancestorDepth);
  const childIndex = Math.min(index, ancestor.childCount - 1);
  if (childIndex < 0) return null;

  return {
    pos: $pos.posAtIndex(childIndex, ancestorDepth),
    node: ancestor.child(childIndex),
  };
}

function moveNodeWithinTabPanel(
  view: EditorView,
  dropPos: number,
  source: NodeSelection,
): boolean {
  const { state } = view;
  const { from: sourceFrom, to: sourceTo, node: sourceNode } = source;

  const $drop = state.doc.resolve(dropPos);
  const panelDepth = $drop.depth;

  if (dropPos > sourceFrom && dropPos < sourceTo) return false;

  let insertPos: number;
  const target = getDirectTarget($drop, panelDepth);
  if (!target) {
    insertPos = $drop.start(panelDepth);
  } else {
    const targetStart = target.pos;
    const targetEnd = targetStart + target.node.nodeSize;
    const midpoint = (targetStart + targetEnd) / 2;
    insertPos = dropPos >= midpoint ? targetEnd : targetStart;
  }

  // Already in place.
  if (insertPos === sourceFrom || insertPos === sourceTo) return false;

  const tr = state.tr;
  tr.delete(sourceFrom, sourceTo);

  const insertAt = tr.mapping.map(insertPos, -1);
  const $insert = tr.doc.resolve(insertAt);
  const index = $insert.index();

  if (!$insert.parent.canReplace(index, index, Fragment.from(sourceNode))) {
    return false;
  }

  tr.insert(insertAt, sourceNode);

  const $placed = tr.doc.resolve(
    Math.min(insertAt, tr.doc.content.size),
  );
  tr.setSelection(Selection.near($placed));
  tr.scrollIntoView();

  view.dispatch(tr);
  return true;
}

// completes a node a drag cut through, adding what its schema needs at each cut edge
function closeNode(node: Node, openStart: number, openEnd: number): Node | null {
  if (openStart <= 0 && openEnd <= 0) return node;
  let content = node.content;
  const lastIndex = content.childCount - 1;
  if (lastIndex === 0) {
    const only = closeNode(content.child(0), openStart - 1, openEnd - 1);
    if (!only) return null;
    content = Fragment.from(only);
  } else if (lastIndex > 0) {
    const first = closeNode(content.child(0), openStart - 1, 0);
    const last = closeNode(content.child(lastIndex), 0, openEnd - 1);
    if (!first || !last) return null;
    content = content.replaceChild(0, first).replaceChild(lastIndex, last);
  }
  return node.type.createAndFill(node.attrs, content, node.marks);
}

// a drag from a toggle's title into its body would drop the title and body without their toggle
function closeCutToggle(slice: Slice): Slice | null {
  let { content, openStart, openEnd } = slice;
  while (content.childCount === 1 && openStart > 0 && openEnd > 0) {
    const node = content.child(0);
    if (node.type.name === "details" && node.childCount > 1) {
      const toggle = closeNode(node, openStart, openEnd);
      return toggle ? new Slice(Fragment.from(toggle), 0, 0) : null;
    }
    content = node.content;
    openStart--;
    openEnd--;
  }
  return slice;
}

export const blockMenuKey = new PluginKey<DecorationSet>("blockMenu");

// A handle advertises move only. Native selections allow a modifier-key copy.
function dragCopies(event: DragEvent) {
  if (event.dataTransfer?.effectAllowed === "move") return false;
  return isMacOS() || isiOS() ? event.altKey : event.ctrlKey;
}

export const BlockDrop = Extension.create({
  name: "blockDrop",
  // Run after the clipboard transforms for IDs, tabs, footnotes and whitespace.
  priority: 90,

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin<DecorationSet>({
        key: blockMenuKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, decorations) {
            const pos = tr.getMeta(blockMenuKey);
            if (pos == null) {
              return tr.docChanged && decorations !== DecorationSet.empty
                ? decorations.map(tr.mapping, tr.doc)
                : decorations;
            }
            if (pos < 0) return DecorationSet.empty;
            const node = tr.doc.nodeAt(pos);
            if (!node) return DecorationSet.empty;
            return DecorationSet.create(tr.doc, [
              Decoration.node(pos, pos + node.nodeSize, { class: "block-menu-target" }),
            ]);
          },
        },
        props: {
          decorations: (state) => blockMenuKey.getState(state),
          dragCopies,
          transformPasted(slice, view) {
            // ProseMirror also runs paste transforms on internal drops. A move
            // must insert the original content, including its IDs and anchors.
            return view.dragging?.move ? view.dragging.slice : slice;
          },
          handleDOMEvents: {
            drop(view, event) {
              if (!view.dragging) return false;
              // The drag source may differ from the selection on a native drag.
              const { node } = view.dragging as { node?: NodeSelection };
              const source = node ?? view.state.selection;
              // The copy modifier can change between dragstart and drop.
              const move = !dragCopies(event);
              // A remote edit or deletion can leave the drag snapshot pointing at stale content.
              const slice = move && !source.content().eq(view.dragging.slice)
                ? null
                : closeCutToggle(view.dragging.slice);
              if (!slice) {
                event.preventDefault();
                view.dragging = null;
                return true;
              }
              if (slice !== view.dragging.slice || move !== view.dragging.move) {
                view.dragging = { ...view.dragging, slice, move };
              }
              if (!move) return false;

              if (!(source instanceof NodeSelection)) return false;
              const drop = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (!drop) return false;
              const $drop = view.state.doc.resolve(drop.pos);

              if ($drop.parent.type.name === "tabPanel") {
                if (!hasTabsBlock(Fragment.from(source.node))) {
                  moveNodeWithinTabPanel(view, drop.pos, source);
                }
                // A failed move must not fall through to a second insertion.
                event.preventDefault();
                view.dragging = null;
                return true;
              }

              if (!isListItem(source.node)) return false;
              const list = source.$from.parent;
              const depth = source.$from.depth;
              // A bare list item dropped onto a sibling's text can create a second
              // list or nest the moved item. Keep the original list and attributes.
              if ($drop.depth >= depth && $drop.node(depth) === list) {
                let boundary = drop.pos;
                if ($drop.depth > depth) {
                  const pos = $drop.before(depth + 1);
                  const dom = view.nodeDOM(pos);
                  if (!(dom instanceof HTMLElement)) return false;
                  const rect = dom.getBoundingClientRect();
                  boundary = event.clientY < rect.top + rect.height / 2
                    ? pos : $drop.after(depth + 1);
                }
                moveBlockTo(editor, { node: source.node, pos: source.from }, boundary);
                event.preventDefault();
                view.dragging = null;
                return true;
              }
              // Without its wrapper, an ordered item dropped outside a list becomes a bullet.
              if (list.type.name === "orderedList" && $drop.parent.type.name !== "listItem") {
                const ordered = list.copy(Fragment.from(source.node));
                view.dragging = {
                  ...view.dragging,
                  slice: new Slice(Fragment.from(ordered), 0, 0),
                };
              }
              return false;
            },
          },
        },
      }),
    ];
  },
});
