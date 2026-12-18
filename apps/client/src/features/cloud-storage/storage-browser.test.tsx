import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  FakeIntersectionObserver,
  mockFileControls,
} from "@/features/integration/components/file-controls.test-utils";
import { StorageBrowser } from "./storage-browser";
import { StoragePicker } from "./storage-picker";
import { storageApi, type StorageItem } from "./storage-service";
vi.mock("./storage-service", async (importActual) => ({
  ...(await importActual<typeof import("./storage-service")>()),
  storageApi: { page: vi.fn(), bytes: vi.fn() },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (s: string, p?: Record<string, string>) => s.replace(/{{(\w+)}}/g, (_, k) => p?.[k] ?? ""),
  }),
}));
beforeEach(mockFileControls);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
const folder: StorageItem = {
  provider: "box",
  kind: "folder",
  itemId: "1",
  name: "Reports",
  webUrl: "https://app.box.com/folder/1",
};
const file: StorageItem = {
  ...folder,
  kind: "file",
  itemId: "2",
  name: "Plan.pdf",
  webUrl: "https://app.box.com/file/2",
};
function mount(view: "list" | "gallery" = "list") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">
        <StorageBrowser
          session={{ provider: "box", key: "viewer" }}
          root={folder}
          view={view}
          onFile={vi.fn()}
        />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

it("loads a gallery thumbnail on first intersection and keeps it while scrolling", async () => {
  vi.mocked(storageApi.page).mockResolvedValue({ items: [{ ...file, hasThumbnail: true }] });
  vi.mocked(storageApi.bytes).mockResolvedValue(new Blob(["image"], { type: "image/png" }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:thumbnail");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const { unmount } = mount("gallery");
  await screen.findByText(file.name);
  const [observer] = FakeIntersectionObserver.instances;
  expect(storageApi.bytes).not.toHaveBeenCalled();
  act(() => observer.report(1));
  const thumbnail = await screen.findByRole("presentation");
  act(() => observer.report(0));
  act(() => observer.report(1));
  expect(screen.queryByRole("presentation")).toBe(thumbnail);
  expect(storageApi.bytes).toHaveBeenCalledTimes(1);
  expect(revoke).not.toHaveBeenCalled();
  unmount();
  expect(revoke).toHaveBeenCalledWith("blob:thumbnail");
});

it("loads additional pages within an embedded folder and bounds navigation to that folder", async () => {
  const sub = { ...folder, itemId: "3", name: "Archive" };
  vi.mocked(storageApi.page)
    .mockResolvedValueOnce({ items: [sub], nextCursor: "next" })
    .mockResolvedValueOnce({ items: [file] })
    .mockResolvedValueOnce({ items: [] });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("button", { name: /Plan.pdf/ })).toBeTruthy();
  expect(storageApi.page).toHaveBeenCalledWith("box", "1", "", "next", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: /Archive/ }));
  await waitFor(() =>
    expect(storageApi.page).toHaveBeenCalledWith("box", "3", "", undefined, expect.anything()),
  );
  expect(screen.getByRole("button", { name: "Reports" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Box" })).toBeNull();
});
it("refreshes an expired continuation from page one, then uses the new cursor", async () => {
  const archive = { ...folder, itemId: "3", name: "Old contents" };
  const page = vi.mocked(storageApi.page);
  page
    .mockClear()
    .mockResolvedValueOnce({ items: [archive], nextCursor: "expired" })
    .mockRejectedValueOnce({ isAxiosError: true, response: { data: { code: "bad_request" } } })
    .mockResolvedValueOnce({ items: [{ ...archive, name: "New contents" }], nextCursor: "fresh" })
    .mockResolvedValueOnce({ items: [file] });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  fireEvent.click(await screen.findByRole("button", { name: "Refresh" }));
  await screen.findByText("New contents");
  expect(screen.queryByText("Old contents")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  await screen.findByText(file.name);
  expect(page.mock.calls.map(([, , , cursor]) => cursor)).toEqual([undefined, "expired", undefined, "fresh"]);
});
it("retries a transient continuation error with the same cursor", async () => {
  const page = vi.mocked(storageApi.page);
  page
    .mockClear()
    .mockResolvedValueOnce({ items: [folder], nextCursor: "next" })
    .mockRejectedValueOnce({ isAxiosError: true, response: { data: { code: "provider_error" } } })
    .mockResolvedValueOnce({ items: [file] });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByText(file.name);
  expect(page.mock.calls.map(([, , , cursor]) => cursor)).toEqual([undefined, "next", "next"]);
});
it("discards a pending search when navigating out of its folder", async () => {
  let finishSearch!: (page: { items: StorageItem[] }) => void;
  const archive = { ...folder, itemId: "3", name: "Archive" };
  vi.mocked(storageApi.page).mockImplementation(async (_provider, folderId, query) => {
    if (query)
      return new Promise((resolve) => {
        finishSearch = resolve;
      });
    return { items: folderId === "1" ? [archive] : [] };
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Search Archive" }), { target: { value: "Plan" } });
  await waitFor(() =>
    expect(storageApi.page).toHaveBeenCalledWith("box", "3", "Plan", undefined, expect.anything()),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reports" }));
  await screen.findByRole("button", { name: "Archive" });
  await act(async () => {
    finishSearch({ items: [file] });
  });
  expect(screen.queryByText("Plan.pdf")).toBeNull();
});
it("shows provider denial without offering to reconnect or disclosing previous rows", async () => {
  vi.mocked(storageApi.page).mockRejectedValueOnce({
    isAxiosError: true,
    response: { data: { code: "forbidden" } },
  });
  mount();
  expect(await screen.findByText(/do not have access/i)).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Connect/i })).toBeNull();
  expect(screen.queryByText("Plan.pdf")).toBeNull();
});

it("keeps selected files and folders across navigation and inserts them in the chosen mode", async () => {
  vi.mocked(storageApi.page)
    .mockResolvedValueOnce({ items: [folder] })
    .mockResolvedValueOnce({ items: [file] });
  const onInsert = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <StoragePicker session={{ provider: "box", key: "viewer" }} onClose={vi.fn()} onInsert={onInsert} />
      </MantineProvider>
    </QueryClientProvider>,
  );
  const insert = screen.getByRole("button", { name: "Insert" });
  expect(insert.hasAttribute("disabled")).toBe(true);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Reports" }));
  fireEvent.click(screen.getByRole("button", { name: "Reports" }));
  fireEvent.click(await screen.findByRole("button", { name: "Plan.pdf" }));
  const removeFolder = screen.getByRole("button", { name: "Remove Reports" });
  expect(removeFolder.tabIndex).toBe(0);
  fireEvent.click(screen.getByRole("radio", { name: "Mention" }));
  fireEvent.click(insert);
  expect(onInsert).toHaveBeenCalledWith([folder, file], "mention");
});

it("exposes the current sort order and reorders the completed listing", async () => {
  vi.mocked(storageApi.page).mockResolvedValue({ items: [folder, file] });
  mount();
  const sort = await screen.findByRole("button", { name: "Sort files" });
  fireEvent.click(sort);
  const current = await screen.findByRole("menuitemradio", { name: "Default order" });
  expect(current.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Name" }));
  expect(screen.getAllByRole("button", { name: /Reports|Plan.pdf/ }).map((row) => row.textContent)).toEqual([
    "Plan.pdf",
    "Reports",
  ]);
});
