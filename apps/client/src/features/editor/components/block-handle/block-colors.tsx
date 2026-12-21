import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { ColorPalette, type ColorChoice } from "../bubble-menu/color-selector";
import { type Block, isCurrentBlock } from "./block-actions";

export function canColorBlock(editor: Editor, { node }: Block) {
  const { textStyle, highlight } = editor.schema.marks;
  return !!textStyle && !!highlight && !node.isAtom &&
    (node.isTextblock ? node.type.allowsMarkType(textStyle) : node.childCount > 0);
}

// Read only the chosen block, and only while the palette is open. Mixed
// formatting has no active swatch, even if the caret is on a colored word.
function blockColors(editor: Editor, { node, pos }: Block) {
  const { textStyle, highlight } = editor.schema.marks;
  const text = new Set<string>();
  const background = new Set<string>();
  node.descendants((child, _, parent) => {
    if (child.isAtom && !child.isText) return false;
    if (!child.isText || !parent.type.allowsMarkType(textStyle)) return;
    text.add(textStyle.isInSet(child.marks)?.attrs.color ?? "");
    background.add(highlight.isInSet(child.marks)?.attrs.color ?? "");
  });
  if (node.isTextblock && !node.content.size) {
    const { selection, storedMarks } = editor.state;
    const marks = selection.from === pos + 1 ? storedMarks ?? [] : [];
    text.add(textStyle.isInSet(marks)?.attrs.color ?? "");
    background.add(highlight.isInSet(marks)?.attrs.color ?? "");
  }
  return { text, highlight: background };
}

export function applyBlockColor(editor: Editor, block: Block, choice: ColorChoice) {
  if (!isCurrentBlock(editor, block) || !canColorBlock(editor, block)) return;
  const { tr } = editor.state;
  const { textStyle, highlight } = editor.schema.marks;
  const from = block.pos + 1;
  const to = from + block.node.content.size;
  const empty = from === to;
  if (empty && (tr.selection.from !== from || !tr.selection.empty)) {
    tr.setSelection(TextSelection.create(tr.doc, from));
  }

  // A single transaction keeps undo atomic and leaves the user's selection alone.
  const types = choice.kind === "remove"
    ? [textStyle, highlight]
    : [choice.kind === "text" ? textStyle : highlight];
  for (const type of types) {
    if (choice.kind === "remove" || !choice.color) {
      if (empty) tr.removeStoredMark(type);
      else tr.removeMark(from, to, type);
    } else {
      const mark = type.create({ color: choice.color, colorName: choice.name.toLowerCase() });
      if (empty) tr.addStoredMark(mark);
      else tr.addMark(from, to, mark);
    }
  }
  editor.view.dispatch(tr);
  editor.view.focus();
}

export function BlockColors({ editor, block, close }: {
  editor: Editor;
  block: Block;
  close: () => void;
}) {
  const active = blockColors(editor, block);
  return (
    <ColorPalette
      inMenu
      isActive={(kind, color) => active[kind].size === 1 && active[kind].has(color)}
      onSelect={(choice) => {
        close();
        applyBlockColor(editor, block, choice);
      }}
    />
  );
}
