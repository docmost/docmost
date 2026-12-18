import { closestListItem } from "@docmost/editor-ext";
import type { ChainedCommands, Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";

// List items nest with the list commands, since the indent extension leaves them alone.
export function increaseIndent(
  editor: Editor,
  chain: ChainedCommands = editor.chain().focus(),
): boolean {
  const listItem = closestListItem(editor.state);
  return (listItem ? chain.sinkListItem(listItem) : chain.indent()).run();
}

export function decreaseIndent(
  editor: Editor,
  chain: ChainedCommands = editor.chain().focus(),
): boolean {
  const listItem = closestListItem(editor.state);
  return (listItem ? chain.liftListItem(listItem) : chain.outdent()).run();
}

// Inserting a node that doesn't fit splits ancestors until it does, which
// tears tables, toggles and code blocks apart, so stop at those.
export function canInsertAtSelection(
  state: EditorState,
  typeName: string,
): boolean {
  const type = state.schema.nodes[typeName];
  if (!type) return false;
  const { $from, $to } = state.selection;
  for (let depth = $from.depth; depth >= 0; depth--) {
    const node = $from.node(depth);
    if (node.type.spec.code) return false;
    const from =
      depth === $from.depth ? $from.index(depth) : $from.indexAfter(depth);
    const to =
      depth === $from.depth && $from.sameParent($to) ? $to.index(depth) : from;
    if (node.canReplaceWith(from, to, type)) return true;
    if (node.type.spec.isolating) return false;
  }
  return false;
}
