import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { canInsertAtSelection } from "./fixed-toolbar.utils";

export interface ToolbarState {
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  isStrike: boolean;
  isCode: boolean;
  isSubscript: boolean;
  isSuperscript: boolean;
  isBulletList: boolean;
  isOrderedList: boolean;
  isTaskList: boolean;
  canBold: boolean;
  canItalic: boolean;
  canUnderline: boolean;
  canBulletList: boolean;
  canOrderedList: boolean;
  canTaskList: boolean;
  canColor: boolean;
  canAlign: boolean;
  canMention: boolean;
  canEmoji: boolean;
  canColumns: boolean;
  canTable: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

// Undo/redo come from either StarterKit's history or the Yjs collaboration
// history extension. During the brief moment a page is rendered with the
// static editor (mainExtensions only, undoRedo disabled), neither is loaded
// and editor.can().undo/redo is undefined. Any command from an extension the
// editor lacks counts as unavailable the same way.
function safeCan(editor: Editor, command: string, ...args: unknown[]): boolean {
  // A fresh can() per check, since dry runs on one can() share a transaction.
  const can = editor.can() as unknown as Record<string, unknown>;
  const fn = can[command];
  return typeof fn === "function"
    ? (fn as (...args: unknown[]) => boolean)(...args)
    : false;
}

export function useToolbarState(editor: Editor | null): ToolbarState | null {
  return useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor || ctx.editor.isDestroyed) return null;
      const can = (command: string, ...args: unknown[]) =>
        safeCan(ctx.editor, command, ...args);
      const state = ctx.editor.state;
      return {
        isBold: ctx.editor.isActive("bold"),
        isItalic: ctx.editor.isActive("italic"),
        isUnderline: ctx.editor.isActive("underline"),
        isStrike: ctx.editor.isActive("strike"),
        isCode: ctx.editor.isActive("code"),
        isSubscript: ctx.editor.isActive("subscript"),
        isSuperscript: ctx.editor.isActive("superscript"),
        isBulletList: ctx.editor.isActive("bulletList"),
        isOrderedList: ctx.editor.isActive("orderedList"),
        isTaskList: ctx.editor.isActive("taskList"),
        canBold: can("toggleBold"),
        canItalic: can("toggleItalic"),
        canUnderline: can("toggleUnderline"),
        canBulletList: can("toggleBulletList"),
        canOrderedList: can("toggleOrderedList"),
        canTaskList: can("toggleTaskList"),
        canColor:
          can("setColor", "#000000") ||
          can("setHighlight", { color: "#000000" }),
        canAlign: can("setTextAlign", "left"),
        canMention: canInsertAtSelection(state, "mention"),
        canEmoji: canInsertAtSelection(state, "text"),
        canColumns: canInsertAtSelection(state, "columns"),
        canTable: canInsertAtSelection(state, "table"),
        canUndo: can("undo"),
        canRedo: can("redo"),
      };
    },
  });
}
