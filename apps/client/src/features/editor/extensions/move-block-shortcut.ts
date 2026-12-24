import { Extension } from "@tiptap/core";
import { moveSelectedBlocks } from "../components/block-handle/block-actions";

export const MoveBlockShortcut = Extension.create({
  name: "moveBlockShortcut",

  addKeyboardShortcuts() {
    return {
      "Alt-ArrowUp": ({ editor }) => moveSelectedBlocks(editor, -1),
      "Alt-ArrowDown": ({ editor }) => moveSelectedBlocks(editor, 1),
    };
  },
});
