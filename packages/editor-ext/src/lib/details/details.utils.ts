import type { Node as PMNode, ResolvedPos } from "@tiptap/pm/model";
import { Selection, TextSelection, type EditorState } from "@tiptap/pm/state";
import { searchAndReplacePluginKey } from "../search-and-replace/search-and-replace";

// find in page shows a closed toggle's body while it holds a match
export function isDetailsBodyShown(
  state: EditorState,
  details: PMNode,
  pos: number,
) {
  if (details.attrs.open) return true;
  const results = searchAndReplacePluginKey.getState(state);
  return !!results?.find(pos + 1, pos + details.nodeSize - 1).length;
}

// a text cursor between a toggle's parts, as Yjs restores on load, moves to the nearest text
export function findTextCursor(selection: Selection) {
  if (!(selection instanceof TextSelection) || !selection.empty) return null;
  const parent = selection.$head.parent.type.name;
  if (parent !== "details" && parent !== "detailsContent") return null;
  return TextSelection.between(selection.$head, selection.$head);
}

// the outermost toggle whose hidden body holds the position, with the end of its title
export function findHidingDetails(state: EditorState, $pos: ResolvedPos) {
  for (let depth = 1; depth < $pos.depth; depth += 1) {
    const node = $pos.node(depth);
    if (node.type.name !== "details") continue;
    if ($pos.node(depth + 1).type.name !== "detailsContent") continue;
    const pos = $pos.before(depth);
    if (isDetailsBodyShown(state, node, pos)) continue;
    return { node, pos, titleEnd: pos + node.firstChild!.nodeSize };
  }
  return null;
}

// a cursor in a hidden body moves to the title end, where the browser draws it
export function findVisibleSelection(
  state: EditorState,
  selection: Selection,
  previousHead: number | null,
) {
  const hiding = findHidingDetails(state, selection.$head);
  if (!hiding) return null;

  const { node, pos, titleEnd } = hiding;
  let visible: Selection = TextSelection.create(state.doc, titleEnd);
  // moving forward off the title skips the body, or the cursor could never leave
  const leavingTitle =
    previousHead !== null &&
    previousHead > pos &&
    previousHead <= titleEnd &&
    selection.head > previousHead;
  if (leavingTitle) {
    visible =
      Selection.findFrom(state.doc.resolve(pos + node.nodeSize), 1) ?? visible;
  }
  // a shift-extended selection keeps its anchor, unless that is hidden too
  const keepAnchor =
    selection instanceof TextSelection &&
    !selection.empty &&
    !findHidingDetails(state, selection.$anchor);
  return keepAnchor
    ? TextSelection.between(selection.$anchor, visible.$head)
    : visible;
}
