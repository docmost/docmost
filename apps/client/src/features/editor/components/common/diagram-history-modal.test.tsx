import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  getDiagramHistory,
  type DiagramRevision,
} from "@/features/attachments/services/diagram-service";
import { DiagramHistoryModal } from "./diagram-history-modal";

vi.mock(
  "@/features/attachments/services/diagram-service",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/features/attachments/services/diagram-service")
    >()),
    getDiagramHistory: vi.fn(),
  }),
);
vi.mock("@/lib/time", () => ({
  formattedDate: (date: Date) => date.toISOString(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, options?: { number: number }) =>
      key.replace("{{number}}", String(options?.number)),
  }),
}));

const versions: DiagramRevision[] = Array.from({ length: 51 }, (_, i) => ({
  id: `a0000000-0000-4000-8000-${String(51 - i).padStart(12, "0")}`,
  version: 51 - i,
  fileName: `Revision ${51 - i}.drawio.svg`,
  createdAt: "2026-01-01T00:00:00.000Z",
  creator: null,
}));
const current = versions.at(-1);

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function openHistory(attachmentId = current.id, mobile = false) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: mobile && media === "(max-width: 800px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">
        <DiagramHistoryModal
          attachmentId={attachmentId}
          type="drawio"
          restoring={false}
          onClose={vi.fn()}
          onRestore={vi.fn()}
        />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

it("opens the block revision outside page one and preserves a later selection while paging", async () => {
  vi.mocked(getDiagramHistory).mockImplementation(
    async (_id, beforeVersion) => ({
      items: versions
        .filter((r) => !beforeVersion || r.version < beforeVersion)
        .slice(0, 25),
      current: beforeVersion ? undefined : current,
    }),
  );
  openHistory(current.id.toUpperCase());
  const preview = await screen.findByAltText(current.fileName);
  expect(preview.getAttribute("src")).toContain(
    `/${current.id}/Revision%201.drawio.svg`,
  );
  const versionButton = (v: number) =>
    screen.getByRole("button", { name: new RegExp(`^Version ${v}\\b`) });
  const pinned = versionButton(1);
  expect(pinned.getAttribute("aria-pressed")).toBe("true");
  expect(pinned.textContent).toContain("Current");
  expect(pinned.parentElement.firstElementChild).toBe(pinned);
  expect(screen.queryByRole("button", { name: "Restore version" })).toBeNull();
  expect(getDiagramHistory).toHaveBeenCalledExactlyOnceWith(
    current.id,
    undefined,
  );

  fireEvent.click(versionButton(45));
  const list = pinned.parentElement;
  fireEvent.scroll(list);
  await screen.findByRole("button", { name: /^Version 2\b/ });
  expect(getDiagramHistory).toHaveBeenLastCalledWith(current.id, 27);
  fireEvent.scroll(list);
  await waitFor(() => expect(list.lastElementChild).toBe(versionButton(1)));
  expect(getDiagramHistory).toHaveBeenLastCalledWith(current.id, 2);
  expect(within(list).getAllByRole("button")).toHaveLength(51);
  expect(versionButton(45).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByAltText("Revision 45.drawio.svg")).toBeDefined();
  fireEvent.click(versionButton(1));
  expect(screen.getByAltText(current.fileName)).toBeDefined();
});

it("recognizes the block's uppercase UUID when its revision is already on the first page", async () => {
  vi.mocked(getDiagramHistory).mockResolvedValue({
    items: versions.slice(0, 25),
  });
  const displayed = versions[6];
  openHistory(displayed.id.toUpperCase());
  const selected = await screen.findByRole("button", { pressed: true });
  expect(selected.textContent).toContain("Version 45");
  expect(selected.textContent).toContain("Current");
  expect(screen.getByAltText(displayed.fileName)).toBeDefined();
  expect(screen.queryByRole("button", { name: "Restore version" })).toBeNull();
});

it("shows the off-page current revision in the mobile picker", async () => {
  vi.mocked(getDiagramHistory).mockResolvedValue({
    items: versions.slice(0, 25),
    current,
  });
  openHistory(current.id, true);
  const picker = await screen.findByRole("combobox", {
    name: "Select version",
  });
  expect((picker as HTMLInputElement).value).toBe("Version 1 · Current");
  fireEvent.click(picker);
  expect(
    await screen.findByRole("option", { name: /^Version 1\b/ }),
  ).toBeDefined();
  expect(screen.getAllByRole("option")).toHaveLength(26);
  expect(screen.getByAltText(current.fileName)).toBeDefined();
});

it("starts at the newest surviving revision when the displayed attachment is gone", async () => {
  vi.mocked(getDiagramHistory).mockResolvedValue({
    items: versions.slice(0, 25),
  });
  openHistory("deleted");
  await screen.findByAltText(versions[0].fileName);
  expect(screen.getByRole("button", { pressed: true }).textContent).toContain(
    "Version 51",
  );
  expect(screen.getByRole("button", { name: "Restore version" })).toBeDefined();
  expect(screen.queryByText("Current")).toBeNull();
});
