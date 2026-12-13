import { afterEach, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

function renderPreview() {
  vi.mocked(storageApi.item).mockResolvedValue({
    itemId: "id:a",
    name: "Report.docx",
    provider: "dropbox",
    kind: "file",
    webUrl: "https://www.dropbox.com/home?preview=Report.docx",
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <StorageFrame session={{ provider: "dropbox", key: "viewer" }} itemId="id:a" onClose={vi.fn()} />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

function previewError(code: string) {
  return new AxiosError("Preview failed", undefined, undefined, undefined, { data: { code } } as any);
}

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
it("fetches bytes only when visible, revokes them when hidden and ignores superseded requests", async () => {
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
  const { result, rerender } = renderHook(({ id, visible }) => useStoragePreview("dropbox", id, visible), {
    initialProps: { id: "id:a", visible: false },
  });
  expect(storageApi.preview).not.toHaveBeenCalled();
  rerender({ id: "id:a", visible: true });
  await waitFor(() => expect(storageApi.bytes).toHaveBeenCalledTimes(1));
  rerender({ id: "id:b", visible: true });
  await waitFor(() => expect(result.current.type).toBe("image"));
  finish(new Blob(["old"], { type: "image/png" }));
  rerender({ id: "id:b", visible: false });
  expect(result.current.type).toBe("idle");
  expect(revoke).toHaveBeenCalledWith("blob:test");
  expect(create).toHaveBeenCalledTimes(1);
});
it("creates an isolated spreadsheet document without external resources or navigation", async () => {
  vi.mocked(storageApi.preview).mockResolvedValue({ type: "content", contentType: "text/html" });
  const sheet =
    '<table><tr><td>Budget</td></tr></table><meta http-equiv="refresh" content="0;url=https://example.org"><a href="https://example.org">link</a>';
  vi.mocked(storageApi.bytes).mockResolvedValue(new NodeBlob([sheet], { type: "text/html" }) as Blob);
  vi.mocked(storageApi.item).mockResolvedValue({
    itemId: "id:a",
    name: "Budget.xlsx",
    provider: "dropbox",
    kind: "file",
    webUrl: "https://www.dropbox.com/home?preview=Budget.xlsx",
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <StorageFrame session={{ provider: "dropbox", key: "viewer" }} itemId="id:a" onClose={vi.fn()} />
      </MantineProvider>
    </QueryClientProvider>,
  );
  const frame = await screen.findByTitle("Budget.xlsx");
  expect(frame.getAttribute("sandbox")).toBe("");
  expect(frame.getAttribute("srcdoc")).toContain("Budget");
  expect(frame.getAttribute("srcdoc")).toContain("default-src 'none'");
  expect(frame.getAttribute("srcdoc")).not.toContain("https://example.org");
});
