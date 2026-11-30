import type { AxiosAdapter } from "axios";
import { afterEach, expect, it, vi } from "vitest";
import api from "@/lib/api-client";
import { uploadFile } from "@/features/page/services/page-service";
import {
  discardDiagramDraft,
  readDiagramDraft,
  writeDiagramDraft,
} from "./diagram-service";

const originalAdapter = api.defaults.adapter;
afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

it("carries the checkpoint, base and publish IDs through autosave and recovery", async () => {
  const draft = { pageId: "page", type: "drawio" as const, draftId: "draft" };
  const id = "20000000-0000-4000-8000-000000000002";
  const checkpointId = "30000000-0000-4000-8000-000000000003";
  const expectedCheckpointId = "40000000-0000-4000-8000-000000000004";
  const baseAttachmentId = "10000000-0000-4000-8000-000000000001";
  const file = new File(["<svg/>"], "Network.drawio.svg");
  const adapter = vi.fn<AxiosAdapter>(async (config) => ({
    config,
    request: { responseURL: `http://localhost/api${config.url}` },
    status: 200,
    statusText: "OK",
    headers: {
      "x-diagram-checkpoint-id": checkpointId,
      "x-diagram-publish-id": id,
      "x-diagram-base-attachment-id": baseAttachmentId,
    },
    data: config.url === "/attachments/diagram-draft" ? file : { checkpointId },
  }));
  api.defaults.adapter = adapter;

  const written = await writeDiagramDraft(draft, file, {
    publishId: id,
    baseAttachmentId,
    expectedCheckpointId,
  });
  expect(written).toBe(checkpointId);
  const recovered = await readDiagramDraft(draft);
  expect(recovered?.checkpointId).toBe(checkpointId);
  expect(recovered?.publishId).toBe(id);
  expect(recovered?.baseAttachmentId).toBe(baseAttachmentId);
  expect(recovered?.file.size).toBe(file.size);
  await uploadFile(
    file,
    { pageId: draft.pageId },
    {
      type: draft.type,
      publishId: recovered.publishId,
    },
  );
  expect(adapter.mock.calls[0][0].data.get("publishId")).toBe(id);
  expect(adapter.mock.calls[0][0].data.get("expectedCheckpointId")).toBe(
    expectedCheckpointId,
  );
  expect(adapter.mock.calls[0][0].data.get("baseAttachmentId")).toBe(
    baseAttachmentId,
  );
  expect(adapter.mock.calls[2][0].data.get("publishId")).toBe(id);
  await discardDiagramDraft(draft, recovered.checkpointId);
  expect(JSON.parse(adapter.mock.calls[3][0].data)).toEqual({
    ...draft,
    checkpointId,
  });
});
