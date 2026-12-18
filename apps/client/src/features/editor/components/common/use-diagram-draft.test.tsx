import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { modals } from "@mantine/modals";
import {
  writeDiagramDraft,
  discardDiagramDraft,
} from "@/features/attachments/services/diagram-service";
import { uploadFile } from "@/features/page/services/page-service";
import { useDiagramDraft } from "./use-diagram-draft";
import { notifyDiagramSaveError } from "./diagram-save-error";

vi.mock("@/features/page/services/page-service", () => ({
  uploadFile: vi.fn(),
}));
vi.mock("@/features/attachments/services/diagram-service", () => ({
  writeDiagramDraft: vi.fn(async () => "written-checkpoint"),
  discardDiagramDraft: vi.fn(async () => {}),
}));
vi.mock("./diagram-save-error", () => ({ notifyDiagramSaveError: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (s: string) => s }),
}));

function setup(recoveredPublishId?: string) {
  const session = {
    draft: { pageId: "page", draftId: "stable-key", type: "drawio" as const },
    fileName: "Network.drawio.svg",
    previousAttachmentId: "published",
    draftBaseAttachmentId: "published",
    initial: null,
    recovered: !!recoveredPublishId,
    checkpointId: recoveredPublishId ? "recovered-checkpoint" : undefined,
    publishId: recoveredPublishId,
    zoom: null,
    update: vi.fn(),
  };
  const close = vi.fn();
  const { result } = renderHook(() =>
    useDiagramDraft({ session, onClose: close }),
  );
  return { session, close, result };
}

afterEach(() => {
  vi.mocked(uploadFile).mockReset();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("keeps the editor’s latest change in their draft when the page has moved on", async () => {
  const { session, close, result } = setup();
  session.update.mockImplementation(() => {
    throw new Error("Diagram changed");
  });
  act(() => {
    result.current.markChanged();
    result.current.publish(() => "<svg/>");
  });
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalled());
  expect(writeDiagramDraft).toHaveBeenCalledWith(
    session.draft,
    expect.any(File),
    { publishId: expect.any(String), baseAttachmentId: "published" },
  );
  expect(uploadFile).not.toHaveBeenCalled();
  expect(discardDiagramDraft).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it("discards a private autosave without changing the attachment or the node", async () => {
  const { session, close, result } = setup();
  const confirm = vi
    .spyOn(modals, "openConfirmModal")
    .mockReturnValue("discard");
  act(() => {
    result.current.markChanged();
    result.current.autosave(() => "<svg/>");
  });
  await waitFor(() => expect(writeDiagramDraft).toHaveBeenCalledTimes(1));
  act(() => result.current.requestClose());
  expect(close).not.toHaveBeenCalled();
  act(() => {
    confirm.mock.calls[0][0].onConfirm?.();
  });
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(discardDiagramDraft).toHaveBeenCalledWith(
    session.draft,
    "written-checkpoint",
  );
  expect(uploadFile).not.toHaveBeenCalled();
  expect(session.update).not.toHaveBeenCalled();
});

it("publishes its last autosave without discarding another tab's checkpoint", async () => {
  const a = setup();
  const b = setup();
  vi.mocked(writeDiagramDraft)
    .mockResolvedValueOnce("checkpoint-a1")
    .mockResolvedValueOnce("checkpoint-a2")
    .mockResolvedValueOnce("checkpoint-b");
  vi.mocked(uploadFile).mockResolvedValueOnce({
    id: "revision-a",
    fileName: "Network.drawio.svg",
    fileSize: 6,
  } as Awaited<ReturnType<typeof uploadFile>>);
  for (const tab of [a, a, b]) {
    act(() => {
      tab.result.current.markChanged();
      tab.result.current.autosave(() => "<svg/>");
    });
    await waitFor(() => expect(tab.result.current.isSaving).toBe(false));
  }
  act(() => a.result.current.publish(() => "<svg/>"));
  await waitFor(() => expect(a.close).toHaveBeenCalledOnce());
  expect(writeDiagramDraft).toHaveBeenCalledTimes(3);
  expect(discardDiagramDraft).toHaveBeenCalledWith(
    a.session.draft,
    "checkpoint-a2",
  );
  expect(b.close).not.toHaveBeenCalled();
});

it("discards local changes without a checkpoint when the first autosave fails", async () => {
  const { close, result } = setup();
  vi.mocked(writeDiagramDraft).mockRejectedValueOnce(
    new Error("Connection lost"),
  );
  const confirm = vi
    .spyOn(modals, "openConfirmModal")
    .mockReturnValue("discard");
  act(() => {
    result.current.markChanged();
    result.current.autosave(() => "<svg/>");
  });
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledOnce());
  act(() => result.current.requestClose());
  act(() => confirm.mock.calls[0][0].onConfirm?.());
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(discardDiagramDraft).not.toHaveBeenCalled();
});

it("retries the same publish after a lost response and gives a later edit a new ID", async () => {
  vi.mocked(uploadFile).mockRejectedValue(new Error("Connection lost"));
  const { result } = setup();
  act(() => {
    result.current.markChanged();
    result.current.publish(() => "<svg/>");
  });
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledTimes(1));
  const firstId = vi.mocked(uploadFile).mock.calls[0][2]?.publishId;
  expect(firstId).toEqual(expect.any(String));
  expect(vi.mocked(writeDiagramDraft).mock.calls[0][2].publishId).toBe(firstId);

  act(() => result.current.publish(() => "<svg/>"));
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledTimes(2));
  expect(vi.mocked(uploadFile).mock.calls[1][2]?.publishId).toBe(firstId);

  act(() => {
    result.current.markChanged();
    result.current.publish(() => "<svg><rect/></svg>");
  });
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledTimes(3));
  const editedId = vi.mocked(uploadFile).mock.calls[2][2]?.publishId;
  expect(editedId).toEqual(expect.any(String));
  expect(editedId).not.toBe(firstId);
});

it("reuses the publish ID stored with a recovered private draft", async () => {
  const publishId = "0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e6f";
  vi.mocked(uploadFile).mockResolvedValueOnce({
    id: "saved",
    fileName: "Network.drawio.svg",
    fileSize: 6,
  } as Awaited<ReturnType<typeof uploadFile>>);
  const { session, close, result } = setup(publishId);
  act(() => result.current.publish(() => "<svg/>"));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(uploadFile).toHaveBeenCalledOnce();
  expect(vi.mocked(uploadFile).mock.calls[0][2]?.publishId).toBe(publishId);
  expect(discardDiagramDraft).toHaveBeenCalledWith(
    session.draft,
    "recovered-checkpoint",
  );
});

it("pauses autosave after a failed publish encounters a newer private draft", async () => {
  const { result, close } = setup("recovered-publish");
  vi.mocked(uploadFile).mockRejectedValueOnce(new Error("Connection lost"));
  vi.mocked(writeDiagramDraft).mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 409 },
  });
  act(() => {
    result.current.markChanged();
    result.current.publish(() => "<svg/>");
  });
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledOnce());
  expect(
    vi.mocked(writeDiagramDraft).mock.calls[0][2].expectedCheckpointId,
  ).toBe("recovered-checkpoint");
  act(() => result.current.markChanged());
  expect(result.current.pending()).toBe(false);
  await act(async () => result.current.autosave(() => "<svg><rect/></svg>"));
  expect(writeDiagramDraft).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(discardDiagramDraft).not.toHaveBeenCalled();
});

it("locks editing only while publishing and unlocks it after an error", async () => {
  const { result, close } = setup();
  let finishDraft: (id: string) => void;
  vi.mocked(writeDiagramDraft).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishDraft = resolve;
      }),
  );
  act(() => {
    result.current.markChanged();
    result.current.autosave(() => "<svg/>");
  });
  await waitFor(() => expect(finishDraft).toBeDefined());
  expect(result.current.isPublishing).toBe(false);
  vi.mocked(uploadFile).mockRejectedValueOnce(new Error("Connection lost"));
  act(() => result.current.publish(() => "<svg/>"));
  expect(result.current.isPublishing).toBe(true);
  await act(async () => finishDraft("checkpoint"));
  await waitFor(() => expect(notifyDiagramSaveError).toHaveBeenCalledOnce());
  expect(result.current.isPublishing).toBe(false);
  expect(close).not.toHaveBeenCalled();
});
