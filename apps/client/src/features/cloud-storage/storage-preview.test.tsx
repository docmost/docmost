import { afterEach, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  FakeIntersectionObserver,
  mockFileControls,
} from "@/features/integration/components/file-controls.test-utils";
import { StorageFrame } from "./storage-frame";
import { useStoragePreview } from "./storage-preview";
import { storageApi } from "./storage-service";
import { AxiosError } from "axios";
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (text: string, values?: Record<string, string>) =>
      text.replace(/\{\{(\w+)\}\}/g, (match, key) => values?.[key] ?? match),
  }),
}));
vi.mock("./storage-service", async (importActual) => ({
  ...(await importActual<typeof import("./storage-service")>()),
  storageApi: { preview: vi.fn(), bytes: vi.fn(), item: vi.fn() },
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function renderPreview(
  name = "Report.docx",
  { provider = "dropbox", pdfViewerEnabled = true, inline = false }: {
    provider?: "dropbox" | "box";
    pdfViewerEnabled?: boolean;
    inline?: boolean;
  } = {},
) {
  mockFileControls();
  vi.stubGlobal("navigator", { pdfViewerEnabled });
  const itemId = provider === "box" ? "123" : "id:a";
  vi.mocked(storageApi.item).mockResolvedValue({
    itemId,
    name,
    provider,
    kind: "file",
    webUrl: provider === "box" ? "https://app.box.com/file/123" : "https://www.dropbox.com/home?preview=" + name,
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <StorageFrame
          session={{ provider, key: "viewer" }}
          itemId={itemId}
          onClose={inline ? undefined : vi.fn()}
        />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

function previewError(code: string) {
  return new AxiosError("Preview failed", undefined, undefined, undefined, { data: { code } } as any);
}

it.each(["box", "dropbox"] as const)("keeps the %s viewer mounted across scrolls", async (provider) => {
  vi.mocked(storageApi.preview).mockResolvedValue(
    provider === "box"
      ? { type: "embed", url: "https://app.box.com/preview/expiring_embed/example" }
      : { type: "content", contentType: "application/pdf" },
  );
  vi.mocked(storageApi.bytes).mockResolvedValue(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:inline");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const { unmount } = renderPreview("Report.pdf", { provider, inline: true });
  const [observer] = FakeIntersectionObserver.instances;
  await screen.findByText("Report.pdf");
  act(() => observer.report(300));
  expect(storageApi.preview).not.toHaveBeenCalled();

  act(() => observer.report(600));
  const frame = await screen.findByTitle("Report.pdf");
  for (const height of [540, 0, 600]) {
    act(() => observer.report(height));
    expect(screen.queryByTitle("Report.pdf")).toBe(frame);
  }
  expect(observer.disconnect).toHaveBeenCalled();
  expect(storageApi.preview).toHaveBeenCalledTimes(1);
  expect(storageApi.bytes).toHaveBeenCalledTimes(provider === "dropbox" ? 1 : 0);
  expect(revoke).not.toHaveBeenCalled();
  unmount();
  if (provider === "dropbox") expect(revoke).toHaveBeenCalledWith("blob:inline");
});

it.each(["Report.pdf", "Report.docx"])("opens %s in the browser PDF viewer and releases its URL", async (name) => {
  const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: pdf.type });
  vi.mocked(storageApi.bytes).mockResolvedValue(pdf);
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const { unmount } = renderPreview(name);
  const frame = await screen.findByTitle(name);
  expect(frame.tagName).toBe("IFRAME");
  expect(frame.getAttribute("src")).toBe("blob:preview");
  expect(frame.hasAttribute("sandbox")).toBe(false);
  expect(create).toHaveBeenCalledWith(pdf);
  expect(storageApi.bytes).toHaveBeenCalledWith("dropbox", "content", "id:a", expect.any(AbortSignal));
  expect(revoke).not.toHaveBeenCalled();
  unmount();
  expect(revoke).toHaveBeenCalledWith("blob:preview");
});

it("offers Dropbox without fetching PDF bytes when inline viewing is disabled", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "application/pdf" });
  renderPreview("Report.pdf", { pdfViewerEnabled: false });
  const open = await screen.findByRole("link", { name: "Open in Dropbox" });
  expect(open.getAttribute("href")).toBe("https://www.dropbox.com/home?preview=Report.pdf");
  expect(storageApi.bytes).not.toHaveBeenCalled();
  expect(screen.queryByTitle("Report.pdf")).toBeNull();
});

it("keeps Box previews sandboxed and independent of browser PDF support", async () => {
  const url = "https://app.box.com/preview/expiring_embed/example";
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "embed", url });
  renderPreview("Report.pdf", { provider: "box", pdfViewerEnabled: false });
  const frame = await screen.findByTitle("Report.pdf");
  expect(frame.getAttribute("src")).toBe(url);
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
  expect(storageApi.bytes).not.toHaveBeenCalled();
});

it("rejects mismatched content before creating a PDF frame", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "application/pdf" });
  vi.mocked(storageApi.bytes).mockResolvedValue(new Blob(["<p>Other content</p>"], { type: "text/html" }));
  const create = vi.spyOn(URL, "createObjectURL");
  renderPreview("Report.pdf");
  expect(await screen.findByText("Preview not available")).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
  expect(screen.queryByTitle("Report.pdf")).toBeNull();
});

it("shows unsupported previews with a Dropbox link instead of a deleted-file error", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "application/pdf" });
  vi.mocked(storageApi.bytes).mockRejectedValue(previewError("preview_unsupported"));
  renderPreview();
  expect(await screen.findByText("Preview not available")).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "Report.docx" })).toBeTruthy();
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Open Report.docx in Dropbox" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open in Dropbox" })).toBeTruthy();
  expect(screen.queryByText("This item was moved or deleted")).toBeNull();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

it("lets a pending preview be retried and rendered when it becomes ready", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "image/png" });
  vi.mocked(storageApi.bytes)
    .mockRejectedValueOnce(previewError("preview_pending"))
    .mockResolvedValueOnce(new Blob(["preview"], { type: "image/png" }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:ready");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  renderPreview();
  expect(await screen.findByText("Preview is being prepared")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Report.docx in Dropbox" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open in Dropbox" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect((await screen.findByRole("img", { name: "Report.docx" })).getAttribute("src")).toBe("blob:ready");
  expect(storageApi.bytes).toHaveBeenCalledTimes(2);
});

it.each([
  ["not_found", "This item was moved or deleted"],
  ["forbidden", "You do not have access to this item in Dropbox"],
])("preserves the %s preview error", async (code, message) => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "application/pdf" });
  vi.mocked(storageApi.bytes).mockRejectedValue(previewError(code));
  renderPreview();
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByText("Preview not available")).toBeNull();
});
it("releases bytes when paused and ignores superseded requests", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "image/png" });
  let finish!: (blob: Blob) => void;
  vi.mocked(storageApi.bytes)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(new Blob(["new"], { type: "image/png" }));
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const { result, rerender } = renderHook(({ id, enabled }) => useStoragePreview("dropbox", id, enabled), {
    initialProps: { id: "id:a", enabled: false },
  });
  expect(storageApi.preview).not.toHaveBeenCalled();
  rerender({ id: "id:a", enabled: true });
  await waitFor(() => expect(storageApi.bytes).toHaveBeenCalledTimes(1));
  rerender({ id: "id:b", enabled: true });
  await waitFor(() => expect(result.current.type).toBe("image"));
  finish(new Blob(["old"], { type: "image/png" }));
  rerender({ id: "id:b", enabled: false });
  expect(result.current.type).toBe("idle");
  expect(revoke).toHaveBeenCalledWith("blob:test");
  expect(create).toHaveBeenCalledTimes(1);
});
it("creates an isolated spreadsheet document without external resources or navigation", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "text/html" });
  const sheet =
    '<table><tr><td>Budget</td></tr></table><meta http-equiv="refresh" content="0;url=https://example.org"><a href="https://example.org">link</a>';
  vi.mocked(storageApi.bytes).mockResolvedValue(new NodeBlob([sheet], { type: "text/html" }) as Blob);
  renderPreview("Budget.xlsx");
  const frame = await screen.findByTitle("Budget.xlsx");
  expect(frame.getAttribute("sandbox")).toBe("");
  expect(frame.getAttribute("srcdoc")).toContain("Budget");
  expect(frame.getAttribute("srcdoc")).toContain("default-src 'none'");
  expect(frame.getAttribute("srcdoc")).not.toContain("https://example.org");
});
