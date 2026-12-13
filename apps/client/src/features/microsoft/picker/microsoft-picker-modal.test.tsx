import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mockFileControls } from "@/features/integration/components/file-controls.test-utils";
import type { M365Item, M365Page } from "../types/microsoft.types";
import { listMicrosoftChildren } from "../services/microsoft-service";
import { MicrosoftPickerModal } from "./microsoft-picker-modal";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_, name) => String(options?.[name] ?? "")),
  }),
}));
vi.mock("@/lib/time", () => ({ timeAgo: () => "Today" }));
vi.mock("@/features/user/atoms/current-user-atom", async () => {
  const { atom } = await import("jotai");
  return { currentUserAtom: atom({ user: { id: "viewer" } }) };
});
vi.mock("../services/microsoft-service", () => ({
  listMicrosoftChildren: vi.fn(),
}));

const file: M365Item = {
  kind: "file",
  driveId: "drive",
  itemId: "1",
  name: "Budget.xlsx",
  webUrl: "https://contoso.sharepoint.com/sites/team/Budget.xlsx",
};
const folder: M365Item = {
  kind: "folder",
  driveId: "drive",
  itemId: "2",
  name: "Reports",
  webUrl: "https://contoso.sharepoint.com/sites/team/Reports",
};

function mount(multiple = true) {
  const onSelect = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <MicrosoftPickerModal onSelect={onSelect} onClose={vi.fn()} multiple={multiple} />
      </MantineProvider>
    </QueryClientProvider>,
  );
  return onSelect;
}

beforeEach(mockFileControls);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(listMicrosoftChildren).mockReset();
});

it("lets a single selection be removed from the shared picker before inserting a mention", async () => {
  vi.mocked(listMicrosoftChildren).mockResolvedValue({ items: [file] });
  const select = mount(false);
  const option = await screen.findByRole("option", { name: file.name });
  fireEvent.click(option);
  fireEvent.click(screen.getByRole("button", { name: "Remove Budget.xlsx" }));
  const insert = screen.getByRole("button", { name: "Insert" });
  expect(insert.hasAttribute("disabled")).toBe(true);
  fireEvent.click(option);
  fireEvent.click(screen.getByRole("radio", { name: "Mention" }));
  fireEvent.click(insert);
  expect(select).toHaveBeenCalledWith([file], "mention");
});

it("discards a late page from a previous folder and retains selected files", async () => {
  let finishPage!: (page: M365Page<M365Item>) => void;
  vi.mocked(listMicrosoftChildren)
    .mockResolvedValueOnce({ items: [folder, file], nextPageToken: "next" })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPage = resolve;
        }),
    )
    .mockResolvedValueOnce({ items: [] });
  const select = mount();
  fireEvent.click(await screen.findByRole("option", { name: file.name }));
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  fireEvent.click(screen.getByRole("option", { name: folder.name }));
  await screen.findByText("This folder is empty");
  await act(async () => {
    finishPage({ items: [{ ...file, itemId: "late", name: "Late.docx" }] });
  });
  expect(screen.queryByText("Late.docx")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Insert" }));
  expect(select).toHaveBeenCalledWith([file], "embed");
});
