import { Document } from "@tiptap/extension-document";
import { Selection } from "@tiptap/pm/state";

// With `block+ footnotes?`, ProseMirror's defaultType after the first block is
// `footnotes` (not a textblock), so GapCursor.valid() rejects every top-level gap.
export const TiptapDocument = Document.extend({
  content: "block+ footnotes?",
  allowGapCursor: true,

  addKeyboardShortcuts() {
    return {
      // the first block has nothing above to merge into, so drop it when it is an empty paragraph
      Backspace: ({ editor }) => {
        const { selection, doc } = editor.state;
        const firstBlock = doc.firstChild;
        if (!selection.empty || selection.$from.depth !== 1) return false;
        if (selection.$from.index(0) !== 0) return false;
        if (firstBlock?.type.name !== "paragraph" || firstBlock.content.size) {
          return false;
        }
        if (!doc.canReplace(0, 1)) return false;

        return editor.commands.command(({ tr }) => {
          tr.delete(0, firstBlock.nodeSize);
          tr.setSelection(Selection.atStart(tr.doc)).scrollIntoView();
          return true;
        });
      },
    };
  },
});
