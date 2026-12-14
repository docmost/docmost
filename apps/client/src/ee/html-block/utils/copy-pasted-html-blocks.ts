import type { Editor, EditorEvents } from "@tiptap/core";
import { v7 as uuid7 } from "uuid";
import type { UploadTarget } from "@docmost/editor-ext";
import { queryClient } from "@/main.tsx";
import { pastedNodes } from "@/features/editor/utils/pasted-nodes";
import {
  getEditorUploadTarget,
  uploadTargetKey,
} from "@/features/editor/utils/upload-target";
import { copyHtmlBlock } from "@/ee/html-block/services/html-block-service";
import type { PastedHtmlBlock } from "@/ee/html-block/types/html-block.types";

export function watchHtmlBlockInsertion(editor: Editor, target: UploadTarget) {
  const onInsert = ({
    transaction,
    appendedTransactions,
  }: EditorEvents["transaction"]) => {
    if (!transaction.docChanged) return;
    editor.off("transaction", onInsert);
    const nodes = pastedNodes(
      transaction,
      appendedTransactions,
      editor.state.doc,
      (node) => node.type.name === "htmlBlock" && !!node.attrs.htmlBlockId,
    );
    const blocks = Array.from(nodes, ([pos, node]) => ({
      pos,
      htmlBlockId: node.attrs.htmlBlockId,
    }));
    void copyPastedHtmlBlocks(editor, blocks, target);
  };
  editor.on("transaction", onInsert);
  // The editor can decline an insertion without dispatching a transaction.
  queueMicrotask(() => editor.off("transaction", onInsert));
}

export function htmlBlockCopyKey(
  id: string,
  target: UploadTarget,
  token: string,
) {
  return ["html-block-copy", uploadTargetKey(target), id, token];
}

export async function copyPastedHtmlBlocks(
  editor: Editor,
  blocks: PastedHtmlBlock[],
  target: UploadTarget,
): Promise<void> {
  if (!blocks.length) return;

  // Give every pasted occurrence its own identity, including same-page copies.
  const tr = editor.state.tr;
  const pending = blocks.map(({ pos, htmlBlockId }) => {
    const token = uuid7();
    tr.setNodeAttribute(pos, "copyToken", token);
    return { token, htmlBlockId };
  });
  editor.view.dispatch(tr.setMeta("addToHistory", false));

  const copies = new Map<string, { source: string; id: string }>();
  await Promise.all(
    pending.map(async ({ token, htmlBlockId }) => {
      try {
        const copy = await queryClient.fetchQuery({
          queryKey: htmlBlockCopyKey(htmlBlockId, target, token),
          queryFn: () => copyHtmlBlock({ htmlBlockId, target }),
          retry: false,
          gcTime: 0,
        });
        copies.set(token, { source: htmlBlockId, id: copy.id });
      } catch {
        // The placeholder keeps the original ID for retry, without allowing edits to it.
      }
    }),
  );
  if (
    !copies.size ||
    editor.isDestroyed ||
    uploadTargetKey(getEditorUploadTarget(editor)) !== uploadTargetKey(target)
  )
    return;

  const replace = editor.state.tr;
  replace.doc.descendants((node, pos) => {
    if (node.type.name !== "htmlBlock") return;
    const copy = copies.get(node.attrs.copyToken);
    if (!copy || node.attrs.htmlBlockId !== copy.source) return;
    replace.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      htmlBlockId: copy.id,
      revision: 1,
      copyToken: null,
    });
  });
  if (replace.docChanged)
    editor.view.dispatch(replace.setMeta("addToHistory", false));
}
