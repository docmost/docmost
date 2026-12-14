import { findChildren, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { generateNodeId } from "@docmost/editor-ext";
import { useState } from "react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { isAxiosError } from "axios";
import { v5 as uuid5, v7 as uuid7 } from "uuid";
import { getFileUrl } from "@/lib/config";
import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import { getAttachmentInfo } from "@/features/page/services/page-service";
import type { DiagramType } from "@/features/attachments/types/attachment.types";
import {
  diagramFileUrl,
  readDiagramDraft,
  type DiagramDraft,
} from "@/features/attachments/services/diagram-service";
import { diagramAttachmentName } from "./diagram-name";
import { diagramZoom, drawingSize } from "./diagram-size";
import { notifyDiagramSaveError } from "./diagram-save-error";
import i18n from "@/i18n";

export interface DiagramSession {
  draft: DiagramDraft;
  fileName: string;
  previousAttachmentId?: string;
  // A recovered draft can predate the revision currently displayed on its block.
  draftBaseAttachmentId: string | undefined;
  checkpointId?: string;
  publishId?: string;
  initial: Blob | null;
  recovered: boolean;
  zoom: number | null;
  update: (attrs?: Record<string, unknown>) => void;
}

function requestDiagram(src: string) {
  return fetch(getFileUrl(src), {
    credentials: "include",
    cache: "no-store",
  });
}

function readDiagramBlob(response: Response) {
  if (!response.ok) throw new Error("Could not load diagram");
  return response.blob();
}

export async function fetchDiagram(src: string) {
  return readDiagramBlob(await requestDiagram(src));
}

export async function fetchDiagramZoom(src: string, width: number) {
  const response = await requestDiagram(src);
  if (response.status === 404) return null;
  const file = await readDiagramBlob(response);
  return diagramZoom(width, drawingSize(await file.text()));
}

export async function hasPublishedRevision(attachmentId: string) {
  try {
    await getAttachmentInfo(attachmentId);
    return true;
  } catch (error) {
    if (
      isAxiosError(error) &&
      error.response?.status === 404 &&
      error.response.data?.message === "File not found"
    )
      return false;
    throw error;
  }
}

function diagramChanged() {
  return new Error(
    i18n.t(
      "This diagram changed while you were editing. Reopen it to continue.",
    ),
  );
}

function separateSharedDraftIds(editor: Editor, node: PMNode, position: number) {
  const key = node.attrs.draftId || node.attrs.attachmentId;
  if (!key) return;
  const blocks = findChildren(
    editor.state.doc,
    (other) =>
      other.type === node.type &&
      (other.attrs.draftId || other.attrs.attachmentId) === key,
  );
  if (blocks.length < 2) return key;

  // Older copies can share one autosave. Keep it reachable on the explicit owner or first block.
  const owner = blocks.find(({ node }) => node.attrs.draftId) ?? blocks[0];
  const tr = editor.state.tr;
  let selected = key;
  for (const [index, block] of blocks.entries()) {
    if (block.pos === owner.pos) continue;
    // Two editors opening the same old document should assign the same IDs.
    const draftId = uuid5(
      JSON.stringify([node.type.name, key, block.node.attrs.id, index]),
      uuid5.URL,
    );
    tr.setNodeAttribute(block.pos, "draftId", draftId);
    if (block.pos === position) selected = draftId;
  }
  editor.view.dispatch(tr.setMeta("addToHistory", false));
  return selected;
}

function chooseDiagramVersion(
  hasPublishedFile: boolean,
  hasDraftBase: boolean,
) {
  return new Promise<"published" | "draft" | null>((resolve) => {
    const message = !hasPublishedFile
      ? i18n.t(
          "The published file is unavailable. Your draft may be older, and saving it will make it the current version.",
        )
      : hasDraftBase
        ? i18n.t(
            "The published diagram has changed since you started this draft. Saving your draft will make it the current version.",
          )
        : i18n.t(
            "Your draft may be older than the published diagram. Saving your draft will make it the current version.",
          );
    modals.openConfirmModal({
      title: i18n.t("Choose a diagram version"),
      children: message,
      centered: true,
      closeButtonProps: { "aria-label": i18n.t("Close") },
      labels: {
        confirm: hasPublishedFile
          ? i18n.t("Open published version")
          : i18n.t("Cancel"),
        cancel: i18n.t("Open my draft"),
      },
      confirmProps: { "data-autofocus": true },
      // Only a click on the draft button chooses the private version.
      cancelProps: { onClick: () => resolve("draft") },
      onConfirm: () => resolve(hasPublishedFile ? "published" : null),
      onClose: () => resolve(null),
    });
  });
}

export function diagramNodeUpdater(
  editor: Editor,
  type: DiagramType,
  revisionOrDraftId: string,
  pos: number,
) {
  const matchesRevision = (node?: PMNode | null) =>
    node?.type.name === type &&
    (node.attrs.attachmentId || node.attrs.draftId) === revisionOrDraftId;
  const findBlocks = (id: string) =>
    findChildren(
      editor.state.doc,
      (node) => node.type.name === type && node.attrs.id === id,
    );

  if (editor.isDestroyed || !editor.isEditable) throw diagramChanged();
  const target = getEditorUploadTarget(editor);
  if (!target) throw diagramChanged();
  const ownerKey = "pageId" in target ? "pageId" : "templateId";
  const ownerId = target[ownerKey];
  const node = editor.state.doc.nodeAt(pos);
  if (!matchesRevision(node)) throw diagramChanged();

  let blockId = node.attrs.id;
  if (!blockId || findBlocks(blockId).length !== 1) {
    blockId = generateNodeId();
    editor.view.dispatch(
      editor.state.tr
        .setNodeAttribute(pos, "id", blockId)
        .setMeta("addToHistory", false),
    );
  }

  return (attrs?: Record<string, unknown>) => {
    if (
      editor.isDestroyed ||
      !editor.isEditable ||
      editor.storage[ownerKey] !== ownerId
    )
      throw diagramChanged();
    const [block, duplicate] = findBlocks(blockId);
    if (!block || duplicate || !matchesRevision(block.node))
      throw diagramChanged();
    if (attrs) {
      const tr = editor.state.tr;
      for (const [key, value] of Object.entries(attrs))
        tr.setNodeAttribute(block.pos, key, value);
      editor.view.dispatch(tr);
    }
  };
}

export function useDiagramEditor(editor: Editor, type: DiagramType) {
  const [session, setSession] = useState<DiagramSession | null>(null);
  const [loading, setLoading] = useState(false);
  const close = () => setSession(null);

  async function open(
    expectedNode: PMNode,
    getPos: () => number | undefined,
    name?: string,
  ) {
    const target = getEditorUploadTarget(editor);
    if (!target || editor.isDestroyed || !editor.isEditable) return;
    setLoading(true);
    try {
      const position = getPos();
      if (position == null) throw diagramChanged();
      const node = editor.state.doc.nodeAt(position);
      if (
        node?.type.name !== type ||
        (node !== expectedNode &&
          (!expectedNode.attrs.id || node.attrs.id !== expectedNode.attrs.id))
      )
        throw diagramChanged();
      const previousAttachmentId = node.attrs.attachmentId || undefined;
      const savedDraftId = separateSharedDraftIds(editor, node, position);
      const draftId = savedDraftId || uuid7();
      const draft = { ...target, type, draftId };
      const fileName =
        name || diagramAttachmentName(node.attrs) || `diagram.${type}.svg`;
      if (!savedDraftId || (name && name !== node.attrs.title)) {
        const tr = editor.state.tr.setNodeAttribute(
          position,
          "draftId",
          draftId,
        );
        if (name) tr.setNodeAttribute(position, "title", name);
        editor.view.dispatch(tr);
      }

      const update = diagramNodeUpdater(
        editor,
        type,
        previousAttachmentId || draftId,
        position,
      );
      const src =
        node.attrs.src ||
        (previousAttachmentId &&
          diagramFileUrl({ id: previousAttachmentId, fileName }));
      const [response, checkpoint] = await Promise.all([
        src ? requestDiagram(src) : null,
        savedDraftId ? readDiagramDraft(draft) : null,
      ]);
      let published: Blob | null = null;
      let recovered = checkpoint;
      let recoverAsNew = false;
      if (response?.status === 404 && recovered && previousAttachmentId) {
        recoverAsNew = !(await hasPublishedRevision(previousAttachmentId));
      } else if (response) {
        published = await readDiagramBlob(response);
      }

      const zoom =
        published && node.attrs.width
          ? diagramZoom(node.attrs.width, drawingSize(await published.text()))
          : null;
      update();
      if (
        recovered &&
        previousAttachmentId &&
        !recoverAsNew &&
        recovered.baseAttachmentId?.toLowerCase() !==
          previousAttachmentId.toLowerCase()
      ) {
        const choice = await chooseDiagramVersion(
          !!published,
          !!recovered.baseAttachmentId,
        );
        if (!choice) return;
        update();
        if (choice === "published") recovered = null;
      } else if (recovered) {
        notifications.show({
          // a notice, not a success, so no tick
          color: "gray",
          message: recoverAsNew
            ? i18n.t(
                "Your private draft was recovered. Saving will create a new diagram.",
              )
            : i18n.t("Your unpublished diagram draft was recovered."),
        });
      }
      setSession({
        draft,
        fileName,
        previousAttachmentId: recoverAsNew ? undefined : previousAttachmentId,
        draftBaseAttachmentId: recovered
          ? recovered.baseAttachmentId
          : previousAttachmentId,
        checkpointId: checkpoint?.checkpointId,
        publishId: recovered?.publishId,
        update,
        recovered: !!recovered,
        initial: recovered?.file || published,
        zoom,
      });
    } catch (err) {
      notifyDiagramSaveError(err);
    } finally {
      setLoading(false);
    }
  }

  function openSelected() {
    const pos = editor.state.selection.from;
    const node = editor.state.doc.nodeAt(pos);
    if (node?.type.name === type) void open(node, () => pos);
  }

  return { open, openSelected, loading, session, close };
}
