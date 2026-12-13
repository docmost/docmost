import { normalizeFolderView, type FolderView } from "@docmost/editor-ext";
import type { NodeViewProps } from "@tiptap/react";
import { useState } from "react";

export function useFolderView({
  editor,
  node,
  updateAttributes,
}: Pick<NodeViewProps, "editor" | "node" | "updateAttributes">) {
  const [override, setOverride] = useState<FolderView | null>(null);
  const layout = (!editor.isEditable && override) || normalizeFolderView(node.attrs.view);

  function onLayoutChange(view: FolderView) {
    if (editor.isEditable) {
      setOverride(null);
      updateAttributes({ view });
    } else {
      setOverride(view);
    }
  }

  return { layout, onLayoutChange };
}
