import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { v7 as uuid7 } from "uuid";
import { Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import { uploadFile } from "@/features/page/services/page-service";
import {
  discardDiagramDraft,
  writeDiagramDraft,
} from "@/features/attachments/services/diagram-service";
import { svgStringToFile } from "@/lib/utils";
import { useDiagramSave } from "./use-diagram-save";
import type { DiagramSession } from "./use-diagram-editor";
import { diagramSizeAt, drawingSize } from "./diagram-size";
import { notifyDiagramSaveError } from "./diagram-save-error";

export type DiagramEditorProps = {
  session: DiagramSession;
  onClose: () => void;
};
type ExportSvg = () => Promise<string> | string;

export function useDiagramDraft({ session, onClose }: DiagramEditorProps) {
  const { t } = useTranslation();
  const queue = useDiagramSave();
  const [isPublishing, setIsPublishing] = useState(false);
  const draftConflict = useRef(false);
  const generation = useRef(session.recovered ? 1 : 0);
  const checkpoint = useRef(
    session.recovered
      ? {
          version: generation.current,
          id: session.checkpointId,
          publishId: session.publishId,
        }
      : null,
  );
  const publishId = useRef(session.publishId);
  const closed = useRef(false);
  const { type, draftId, ...target } = session.draft;

  const markChanged = () => {
    generation.current++;
    publishId.current = undefined;
  };
  const getPublishId = () => (publishId.current ??= uuid7());
  const pending = () =>
    !closed.current &&
    !draftConflict.current &&
    generation.current > (checkpoint.current?.version ?? 0) &&
    !queue.isSavingRef.current;

  async function saveDraft(file: File, version: number, id: string) {
    try {
      const checkpointId = await writeDiagramDraft(session.draft, file, {
        publishId: id,
        baseAttachmentId: session.draftBaseAttachmentId,
        expectedCheckpointId: checkpoint.current?.id ?? session.checkpointId,
      });
      checkpoint.current = { version, id: checkpointId, publishId: id };
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        draftConflict.current = true;
        throw new Error(
          t(
            "Autosave paused because the saved draft changed. Your edits are still in this tab.",
          ),
        );
      }
      throw error;
    }
  }

  async function discardCheckpoint() {
    if (checkpoint.current?.id) {
      await discardDiagramDraft(session.draft, checkpoint.current.id);
    }
  }

  const autosave = (exportSvg: ExportSvg) => {
    if (!pending()) return;
    const version = generation.current;
    const id = getPublishId();
    void queue
      .autosave(async () => {
        const file = await svgStringToFile(await exportSvg(), session.fileName);
        await saveDraft(file, version, id);
      })
      .catch(notifyDiagramSaveError);
  };

  const publish = (exportSvg: ExportSvg) => {
    if (closed.current) return;
    closed.current = true;
    setIsPublishing(true);
    void queue
      .save(async () => {
        if (generation.current || !session.previousAttachmentId) {
          const version = generation.current;
          const id = getPublishId();
          const svg = await exportSvg();
          const file = await svgStringToFile(svg, session.fileName);
          try {
            session.update();
            const attachment = await uploadFile(file, target, {
              type,
              previousAttachmentId: session.previousAttachmentId,
              publishId: id,
            });
            session.update({
              src: `/api/files/${attachment.id}/${encodeURIComponent(attachment.fileName)}`,
              title: attachment.fileName,
              size: attachment.fileSize,
              attachmentId: attachment.id,
              draftId,
              ...diagramSizeAt(session.zoom, drawingSize(svg)),
            });
          } catch (error) {
            if (
              !draftConflict.current &&
              checkpoint.current?.publishId !== id
            ) {
              await saveDraft(file, version, id);
            }
            throw error;
          }
        }
        void discardCheckpoint().catch(notifyDiagramSaveError);
        onClose();
      })
      .catch((error) => {
        closed.current = false;
        notifyDiagramSaveError(error);
      })
      .finally(() => setIsPublishing(false));
  };

  const requestClose = () => {
    if (closed.current) return;
    if (!generation.current) {
      closed.current = true;
      onClose();
      return;
    }
    modals.openConfirmModal({
      title: t("Unsaved changes"),
      children: (
        <Text size="sm">
          {t("You have unsaved changes that will be lost.")}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Discard"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => {
        closed.current = true;
        void queue
          .save(async () => {
            await discardCheckpoint();
            onClose();
          })
          .catch((error) => {
            closed.current = false;
            notifyDiagramSaveError(error);
          });
      },
    });
  };

  return {
    isSaving: queue.isSaving,
    isPublishing,
    markChanged,
    pending,
    autosave,
    publish,
    requestClose,
  };
}
