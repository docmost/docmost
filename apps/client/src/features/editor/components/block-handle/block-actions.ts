import { generateNodeId } from "@docmost/editor-ext";
import type { Editor } from "@tiptap/core";
import { Fragment, type Node, type ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { StepMap } from "@tiptap/pm/transform";
import { v7 as uuid7 } from "uuid";

export type Block = { node: Node; pos: number };

export function blockAt(editor: Editor, pos: number): Block | null {
  if (editor.isDestroyed || !editor.isEditable || pos < 0 || pos >= editor.state.doc.content.size) {
    return null;
  }
  const node = editor.state.doc.nodeAt(pos);
  return node?.isBlock ? { node, pos } : null;
}

export function isCurrentBlock(editor: Editor, block: Block) {
  return blockAt(editor, block.pos)?.node === block.node;
}

export function isListItem(node: Node) {
  return node.type.name === "listItem" || node.type.name === "taskItem";
}

function apply(editor: Editor, tr: Transaction, target: number | Selection) {
  const selection = typeof target === "number"
    ? Selection.near(tr.doc.resolve(Math.min(target, tr.doc.content.size)))
    : target;
  editor.view.dispatch(tr.setSelection(selection).scrollIntoView());
  editor.view.focus();
  return true;
}

export function canMove($pos: ResolvedPos, direction: -1 | 1) {
  const index = $pos.index();
  const neighbor = $pos.parent.maybeChild(index + direction);
  if (!neighbor || (!neighbor.type.isInGroup("block") && !isListItem(neighbor))) {
    return false;
  }
  const start = Math.min(index, index + direction);
  return $pos.parent.canReplace(
    start,
    start + 2,
    Fragment.from([$pos.parent.child(start + 1), $pos.parent.child(start)]),
  );
}

export function moveBlock(editor: Editor, block: Block, direction: -1 | 1) {
  if (!isCurrentBlock(editor, block)) return false;
  const { pos, node } = block;
  const $pos = editor.state.doc.resolve(pos);
  if (!canMove($pos, direction)) return false;
  const neighbor = $pos.parent.child($pos.index() + direction);
  const boundary = direction < 0
    ? pos - neighbor.nodeSize
    : pos + node.nodeSize + neighbor.nodeSize;
  return moveBlockTo(editor, block, boundary);
}

// Both touch drops and menu moves use a boundary in the original document.
export function moveBlockTo(editor: Editor, block: Block, boundary: number) {
  if (!isCurrentBlock(editor, block)) return false;
  const { pos, node } = block;
  const { doc, tr } = editor.state;
  if (boundary < 0 || boundary > doc.content.size) return false;
  if (boundary >= pos && boundary <= pos + node.nodeSize) return false;

  const $from = doc.resolve(pos);
  if (!$from.sameParent(doc.resolve(boundary))) return false;
  if (!$from.parent.canReplace($from.index(), $from.index() + 1)) return false;
  tr.delete(pos, pos + node.nodeSize);
  const to = tr.mapping.map(boundary);
  const $to = tr.doc.resolve(to);
  if (!$to.parent.canReplaceWith($to.index(), $to.index(), node.type)) return false;
  tr.insert(to, node);
  return apply(editor, tr, shiftSelection(editor.state.selection, block, tr, to) ?? to);
}

// A selection inside the moved block keeps its place in it, so repeated keyboard moves don't lose it.
function shiftSelection(selection: Selection, { pos, node }: Block, tr: Transaction, to: number) {
  if (selection.from < pos || selection.to > pos + node.nodeSize) return undefined;
  // Mapping, unlike rebuilding from JSON, works for every selection type (gap cursors have no anchor).
  return selection.map(tr.doc, StepMap.offset(to - pos));
}

const cells = ["column", "tableCell", "tableHeader", "tabPanel"];

// The block a keyboard move acts on: the innermost one around the selection that can move,
// a list item rather than its text, and never out of its list, table cell, column or tab.
export function blockToMove(editor: Editor, direction: -1 | 1): Block | null {
  const { selection, doc } = editor.state;
  const { $from } = selection;
  const blocks: Block[] = [];
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    blocks.push({ node: selection.node, pos: selection.from });
  }
  for (let depth = $from.depth; depth > 0; depth--) {
    blocks.push({ node: $from.node(depth), pos: $from.before(depth) });
  }
  for (const block of blocks) {
    if (selection.to > block.pos + block.node.nodeSize) return null;
    const $pos = doc.resolve(block.pos);
    if (block.node.isTextblock && isListItem($pos.parent)) continue;
    if (cells.includes(block.node.type.name)) return null;
    if (canMove($pos, direction)) return block;
    if (isListItem(block.node)) return null;
  }
  return null;
}

function duplicate(node: Node): Node {
  const marks = node.marks.filter((mark) => mark.type.name !== "comment");
  if (node.isText) return node.mark(marks);
  const attrs = { ...node.attrs };
  if (["paragraph", "heading", "sectionAnchor", "transclusionSource", "tab", "drawio", "excalidraw"].includes(node.type.name)) {
    attrs.id = generateNodeId();
  }
  if (node.type.name === "drawio" || node.type.name === "excalidraw") {
    attrs.draftId = attrs.attachmentId ? uuid7() : null;
  }
  const children: Node[] = [];
  node.forEach((child) => children.push(duplicate(child)));
  return node.type.create(attrs, children, marks);
}

export function duplicateBlock(editor: Editor, block: Block) {
  if (!isCurrentBlock(editor, block)) return false;
  const { pos, node } = block;
  const after = pos + node.nodeSize;
  const $after = editor.state.doc.resolve(after);
  if (!$after.parent.canReplaceWith($after.index(), $after.index(), node.type)) return false;
  return apply(editor, editor.state.tr.insert(after, duplicate(node)), after);
}

export function deleteBlock(editor: Editor, block: Block) {
  if (!isCurrentBlock(editor, block)) return false;
  const $pos = editor.state.doc.resolve(block.pos);
  const onlyItem = isListItem(block.node) && $pos.parent.childCount === 1;
  const from = onlyItem ? $pos.before() : block.pos;
  const to = onlyItem ? $pos.after() : block.pos + block.node.nodeSize;
  return apply(editor, editor.state.tr.delete(from, to), from);
}

export function selectBlockText(editor: Editor, block: Block) {
  if (!isCurrentBlock(editor, block)) return false;
  const { pos, node } = block;
  const { doc, tr } = editor.state;
  if (node.isAtom) {
    editor.view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)));
    return true;
  }
  const start = Selection.findFrom(doc.resolve(pos), 1, true);
  const end = Selection.findFrom(doc.resolve(pos + node.nodeSize), -1, true);
  if (!start || !end || start.from > end.to) return false;
  editor.view.dispatch(tr.setSelection(TextSelection.create(doc, start.from, end.to)));
  return true;
}

// A list item can become a different block without converting the rest of the list.
function replaceBlock(editor: Editor, block: Block, nodes: Node[], insert = false) {
  const { doc, tr } = editor.state;
  let from = block.pos;
  let to = from + block.node.nodeSize;
  let target = insert ? to : from;
  if (isListItem(block.node)) {
    const $item = doc.resolve(from);
    const list = $item.parent;
    const before = list.content.cut(0, $item.parentOffset + (insert ? block.node.nodeSize : 0));
    const after = list.content.cut($item.parentOffset + block.node.nodeSize);
    from = $item.before();
    to = $item.after();
    target = from;
    if (before.size) {
      const prefix = list.copy(before);
      nodes.unshift(prefix);
      target += prefix.nodeSize;
    }
    if (after.size) {
      const attrs = list.type.name === "orderedList"
        ? { ...list.attrs, start: list.attrs.start + before.childCount }
        : list.attrs;
      nodes.push(list.type.create(attrs, after));
    }
  } else if (insert) {
    from = to;
  }

  const $from = doc.resolve(from);
  const replacement = Fragment.from(nodes);
  if (!$from.parent.canReplace($from.index(), doc.resolve(to).index(), replacement)) return false;
  return apply(editor, tr.replaceWith(from, to, replacement), target);
}

export function insertBelow(editor: Editor, block: Block) {
  if (!isCurrentBlock(editor, block)) return null;
  const paragraph = editor.schema.nodes.paragraph.create();
  if (!replaceBlock(editor, block, [paragraph], true)) return null;
  const { from, to } = editor.state.selection;
  return { from, to };
}

export function blockType(editor: Editor, block: Block) {
  return isListItem(block.node)
    ? editor.state.doc.resolve(block.pos).parent.type.name
    : block.node.type.name;
}

function blockContent(node: Node) {
  if (node.isTextblock) return Fragment.from(node);
  if (node.type.name === "details") {
    const title = node.firstChild!;
    const body = node.lastChild!.content;
    if (!title.content.size && body.size) return body;
    return Fragment.from(node.type.schema.nodes.paragraph.create(null, title.content)).append(body);
  }
  return node.content;
}

// Converting an inline mention or attachment to plain text would silently lose it.
export function canConvertToCode(node: Node) {
  const first = node.isTextblock ? node : node.firstChild;
  return first?.content.content.every(
    (child) => child.isText || child.type.name === "hardBreak",
  );
}

export function changeBlockType(editor: Editor, block: Block, type: string, level?: number) {
  if (!isCurrentBlock(editor, block)) return false;
  const { nodes } = editor.schema;
  const content = blockContent(block.node);
  const first = content.firstChild;
  if (!first?.isTextblock || !nodes[type]) return false;
  const rest = content.cut(first.nodeSize);
  const paragraph = nodes.paragraph.create(first.attrs, first.content);
  let result: Node;

  switch (type) {
    case "bulletList":
    case "orderedList":
    case "taskList": {
      const itemType = type === "taskList" ? nodes.taskItem : nodes.listItem;
      const children = Fragment.from(paragraph).append(rest);
      if (!itemType.validContent(children)) return false;
      result = nodes[type].create(null, itemType.create(null, children));
      break;
    }
    case "blockquote":
    case "callout":
    case "transclusionSource":
      if (!nodes[type].validContent(content)) return false;
      result = nodes[type].create(null, content);
      break;
    case "details":
      result = nodes.details.create({ open: true }, [
        nodes.detailsSummary.create(null, first.content),
        nodes.detailsContent.create(null, rest),
      ]);
      break;
    default: {
      let inline = first.content;
      if (type === "codeBlock") {
        if (!canConvertToCode(first)) return false;
        const text = first.textBetween(0, first.content.size, "", "\n");
        inline = text ? Fragment.from(editor.schema.text(text)) : Fragment.empty;
      }
      if (!nodes[type].validContent(inline)) return false;
      result = nodes[type].create({ ...first.attrs, level }, inline);
      return replaceBlock(editor, block, [result, ...rest.content]);
    }
  }
  return replaceBlock(editor, block, [result]);
}
