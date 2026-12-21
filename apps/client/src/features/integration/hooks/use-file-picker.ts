import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { v4 as uuid } from "uuid";

// Only the editor that inserted a new placeholder should open its picker.
// A pending key copied from a page, history, or another editor is inert.
const requests = new WeakMap<Editor, string>();

export function requestFilePicker(editor: Editor) {
  const key = uuid();
  requests.set(editor, key);
  return key;
}

export function useFilePicker(editor: Editor, key: string | null) {
  const picker = useState(() => !!key && editor.isEditable && requests.get(editor) === key);
  useEffect(() => {
    if (key && requests.get(editor) === key) requests.delete(editor);
  }, [editor, key]);
  return picker;
}
