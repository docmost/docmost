import api from "@/lib/api-client";
import type { UploadTarget } from "@docmost/editor-ext";
import type { DiagramType, IPageAttachment } from "../types/attachment.types";

export type DiagramDraft = UploadTarget & {
  type: DiagramType;
  draftId: string;
};

type DraftCheckpoint = {
  publishId?: string;
  baseAttachmentId?: string;
};

export async function readDiagramDraft(
  draft: DiagramDraft,
): Promise<(DraftCheckpoint & { file: Blob; checkpointId: string }) | null> {
  const { data, headers } = await api.post<Blob>(
    "/attachments/diagram-draft",
    draft,
    { responseType: "blob" },
  );
  if (!data?.size) return null;
  return {
    file: data.slice(0, data.size, "image/svg+xml"),
    checkpointId: headers["x-diagram-checkpoint-id"],
    publishId: headers["x-diagram-publish-id"],
    baseAttachmentId: headers["x-diagram-base-attachment-id"],
  };
}

export async function writeDiagramDraft(
  draft: DiagramDraft,
  file: File,
  {
    publishId,
    baseAttachmentId,
    expectedCheckpointId,
  }: DraftCheckpoint & {
    expectedCheckpointId?: string;
  } = {},
) {
  const data = new FormData();
  for (const [key, value] of Object.entries(draft)) data.append(key, value);
  if (publishId) data.append("publishId", publishId);
  if (baseAttachmentId) data.append("baseAttachmentId", baseAttachmentId);
  if (expectedCheckpointId)
    data.append("expectedCheckpointId", expectedCheckpointId);
  data.append("file", file);
  const { checkpointId } = await api.post<unknown, { checkpointId: string }>(
    "/files/upload",
    data,
  );
  return checkpointId;
}

export async function discardDiagramDraft(
  draft: DiagramDraft,
  checkpointId: string,
) {
  await api.post("/attachments/discard-diagram-draft", {
    ...draft,
    checkpointId,
  });
}

export type DiagramRevision = Pick<
  IPageAttachment,
  "id" | "fileName" | "createdAt" | "creator"
> & { version: number };

export function diagramFileUrl({
  id,
  fileName,
}: Pick<DiagramRevision, "id" | "fileName">) {
  return `/api/files/${id}/${encodeURIComponent(fileName)}`;
}

export async function getDiagramHistory(
  attachmentId: string,
  beforeVersion?: number,
) {
  const response = await api.post<{
    items: DiagramRevision[];
    current?: DiagramRevision;
  }>("/attachments/diagram-history", { attachmentId, beforeVersion });
  return response.data;
}
