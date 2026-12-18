import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { v7 as uuid7 } from "uuid";
import type { Editor } from "@tiptap/core";
import type { DiagramType } from "@/features/attachments/types/attachment.types";
import {
  diagramFileUrl,
  type DiagramRevision,
} from "@/features/attachments/services/diagram-service";
import { uploadFile } from "@/features/page/services/page-service";
import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import {
  diagramNodeUpdater,
  fetchDiagram,
  fetchDiagramZoom,
  hasPublishedRevision,
} from "./use-diagram-editor";
import { diagramSizeAt, drawingSize } from "./diagram-size";
import { notifyDiagramSaveError } from "./diagram-save-error";
import { DiagramHistoryModal } from "./diagram-history-modal";

export function useDiagramHistory(editor: Editor, type: DiagramType) {
  const [target, setTarget] = useState<{
    id: string;
    update: ReturnType<typeof diagramNodeUpdater>;
    src?: string;
    width?: number;
  }>();
  const [restoring, setRestoring] = useState(false);
  const restoreAttempt = useRef<{
    revisionId: string;
    publishId: string;
    previousAttachmentId: string;
  } | null>(null);

  function close() {
    restoreAttempt.current = null;
    setTarget(undefined);
    if (!editor.isDestroyed) {
      editor.commands.focus(undefined, { scrollIntoView: false });
    }
  }

  async function restore(selected: DiagramRevision) {
    const scope = getEditorUploadTarget(editor);
    if (
      !target ||
      !scope ||
      restoring ||
      selected.id === target.id.toLowerCase()
    ) {
      return;
    }
    const { update } = target;
    setRestoring(true);
    try {
      update();
      const [blob, displayedExists] = await Promise.all([
        fetchDiagram(diagramFileUrl(selected)),
        hasPublishedRevision(target.id),
      ]);
      const zoom =
        displayedExists && target.width && target.src
          ? await fetchDiagramZoom(target.src, target.width)
          : null;
      const file = new File([blob], selected.fileName, {
        type: "image/svg+xml",
      });
      update();
      if (restoreAttempt.current?.revisionId !== selected.id) {
        restoreAttempt.current = {
          revisionId: selected.id,
          publishId: uuid7(),
          previousAttachmentId: displayedExists ? target.id : selected.id,
        };
      }
      const saved = await uploadFile(file, scope, {
        type,
        previousAttachmentId: restoreAttempt.current.previousAttachmentId,
        publishId: restoreAttempt.current.publishId,
      });
      update({
        src: diagramFileUrl(saved),
        title: saved.fileName,
        size: saved.fileSize,
        attachmentId: saved.id,
        ...(zoom != null &&
          diagramSizeAt(zoom, drawingSize(await blob.text()))),
      });
      close();
    } catch (error) {
      if (
        isAxiosError(error) &&
        error.response?.status === 400 &&
        error.response.data?.message === "Invalid previous diagram revision"
      ) {
        restoreAttempt.current = null;
      }
      notifyDiagramSaveError(error);
    } finally {
      setRestoring(false);
    }
  }

  function open() {
    const pos = editor.state.selection.from;
    const attrs = editor.state.doc.nodeAt(pos)?.attrs;
    const id = attrs?.attachmentId;
    if (!id) return;
    try {
      const update = diagramNodeUpdater(editor, type, id, pos);
      setTarget({ id, update, width: attrs.width, src: attrs.src });
    } catch (error) {
      notifyDiagramSaveError(error);
    }
  }

  const dialog = target && (
    <DiagramHistoryModal
      attachmentId={target.id}
      type={type}
      restoring={restoring}
      onRestore={restore}
      onClose={close}
    />
  );

  return { open, dialog };
}
