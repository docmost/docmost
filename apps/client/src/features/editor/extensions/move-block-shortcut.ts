import { Extension, type Editor } from "@tiptap/core";
import {
  blockToMove,
  moveBlock,
} from "../components/block-handle/block-actions";

function move(editor: Editor, direction: -1 | 1) {
  const block = blockToMove(editor, direction);
  return block ? moveBlock(editor, block, direction) : false;
}

export const MoveBlockShortcut = Extension.create({
  name: "moveBlockShortcut",

  addKeyboardShortcuts() {
    return {
      "Alt-ArrowUp": ({ editor }) => move(editor, -1),
      "Alt-ArrowDown": ({ editor }) => move(editor, 1),
    };
  },
});
