import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseRow, IBaseView } from "@/ee/base/types/base.types";

vi.hoisted(() => {
  const warn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (String(args[0]).startsWith("[DEPRECATED] atomFamily")) return;
    warn(...args);
  };
});
const features = vi.hoisted(() => ({ current: [] as string[] }));
const fixture = vi.hoisted(() => ({
  base: undefined as unknown,
  baseLoading: false,
  baseError: null as unknown,
  rows: undefined as unknown,
}));

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
    i18n: { language: "en-US" },
  }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}));
vi.mock("@/ee/hooks/use-feature", () => ({
  useHasFeature: (feature: string) => features.current.includes(feature),
}));
vi.mock("@/ee/base/hooks/use-base-socket", () => ({ useBaseSocket: () => {} }));
vi.mock("@/ee/base/queries/base-query", () => ({
  useBaseQuery: () => ({
    data: fixture.baseLoading ? undefined : fixture.base,
    isLoading: fixture.baseLoading,
    error: fixture.baseError,
  }),
}));
vi.mock("@/ee/base/queries/base-row-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ee/base/queries/base-row-query")>()),
  useBaseRowsQuery: () => ({
    data: fixture.rows,
    isLoading: false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
}));
vi.mock("@/features/page/queries/page-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/page/queries/page-query")>()),
  usePageQuery: () => ({ data: undefined }),
}));
vi.mock("@/features/user/hooks/use-current-user", () => ({
  default: () => ({ data: undefined }),
}));
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => ({ timeZone: "UTC", weekStart: 1, today: "2026-11-28" }),
}));
vi.mock("@/ee/security/hooks/use-export-disabled", () => ({
  useExportDisabled: () => ({ exportDisabled: false, exportDisabledLabel: null }),
}));
vi.mock("@/ee/security/hooks/use-disable-print", () => ({ useDisablePrint: () => {} }));
vi.mock("@/ee/base/components/row-detail-modal/row-detail-modal", async () => {
  const { createElement } = await import("react");
  const { useBaseEditable } = await import("@/ee/base/context/base-editable");
  return {
    RowDetailModal: () =>
      createElement("output", { "data-row-modal-editable": String(useBaseEditable()) }),
  };
});
vi.mock("@/features/page/trash/components/deleted-page-banner", () => ({
  DeletedPageBanner: () => null,
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn(), update: vi.fn(), hide: vi.fn() } }));
vi.mock("@/ee/base/services/base-service", () => ({
  listRows: vi.fn(),
  createRow: vi.fn(),
  updateRow: vi.fn(),
  deleteRow: vi.fn(),
  deleteRows: vi.fn(),
  getRowInfo: vi.fn(),
  reorderRow: vi.fn(),
  createView: vi.fn(),
  updateView: vi.fn(),
  deleteView: vi.fn(),
  createProperty: vi.fn(),
  updateProperty: vi.fn(),
  deleteProperty: vi.fn(),
  reorderProperty: vi.fn(),
  exportBaseToCsv: vi.fn(),
}));

import { queryClient } from "@/main.tsx";
import { updateRow } from "@/ee/base/services/base-service";
import { BaseView } from "./base-view";
import {
  dragPointer,
  pointer,
  restorePointerCapture,
  stubPointerEvents,
} from "./timeline/pointer-test-utils";
import {
  restoreScrollerLayout,
  stubScrollerLayout,
} from "./timeline/scroller-layout-test-utils";

const timelineView = (datePropertyId = "due") =>
  ({
    id: "v1",
    pageId: "base-1",
    name: "Roadmap",
    type: "timeline",
    position: "a0",
    config: { timeline: { datePropertyId } },
  }) as unknown as IBaseView;
const tableView = { id: "v2", pageId: "base-1", name: "All", type: "table", position: "a1", config: {} } as unknown as IBaseView;
const baseWith = (views: IBaseView[]) =>
  ({
    id: "base-1",
    spaceId: "space-1",
    name: "Plan",
    properties: [
      { id: "title", pageId: "base-1", name: "Title", type: "text", position: "a0", typeOptions: {}, isPrimary: true },
      { id: "due", pageId: "base-1", name: "Due", type: "date", position: "a1", typeOptions: {}, isPrimary: false },
    ],
    views,
  }) as unknown as IBase;
const row = (id: string, cells: Record<string, unknown>) =>
  ({ id, pageId: "base-1", cells, position: id }) as unknown as IBaseRow;
fixture.rows = {
  pages: [{ items: [row("r1", { title: "Launch", due: { start: "2026-11-20", end: "2026-11-24" } }), row("r2", { title: "Someday" })] }],
  pageParams: [null],
};

const bar = () => document.querySelector<HTMLElement>('[data-timeline-bar="r1"]');
const rowModalEditable = () =>
  document.querySelector("[data-row-modal-editable]")!.getAttribute("data-row-modal-editable");

function renderBaseView() {
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <MemoryRouter>
          <BaseView pageId="base-1" />
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>,
  );
}

async function renderTimelineView() {
  renderBaseView();
  await waitFor(() => expect(bar()).not.toBeNull(), { timeout: 5000 });
}

beforeEach(() => {
  features.current = ["bases", "bases:timeline"];
  fixture.base = baseWith([timelineView(), tableView]);
  fixture.baseLoading = false;
  fixture.baseError = null;
  queryClient.clear();
  vi.mocked(updateRow).mockReset();
  stubScrollerLayout(1000, 600);
  stubPointerEvents();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  restoreScrollerLayout();
  restorePointerCapture();
  vi.unstubAllGlobals();
});

describe("BaseView timeline licensing", () => {
  it("shows a timeline read-only under an upgrade notice without the feature", async () => {
    features.current = ["bases"];
    await renderTimelineView();

    expect(screen.getByText(/^Timeline is available in the Docmost paid editions\./)).toBeTruthy();
    expect(bar()!.querySelector("[data-timeline-handle]")).toBeNull();
    expect(document.querySelector('[data-timeline-row="new"]')).toBeNull();
    expect(document.querySelector("[data-timeline-creatable]")).toBeNull();

    const left = bar()!.style.left;
    dragPointer(bar()!, 500, 620);
    expect(bar()!.style.left).toBe(left);
    const undatedTrack = document.querySelector('[data-timeline-row="r2"] > :last-child')!;
    fireEvent.pointerMove(undatedTrack, pointer(700));
    expect(document.querySelector("[data-timeline-placeholder]")).toBeNull();
    expect(updateRow).not.toHaveBeenCalled();

    expect(screen.queryByRole("button", { name: "Timeline settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bar properties" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Table properties" })).toBeNull();
  });

  it("keeps the base around a locked timeline editable", async () => {
    features.current = ["bases"];
    await renderTimelineView();

    expect(screen.getByRole("button", { name: "Add view" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import CSV" })).toBeTruthy();
    expect(rowModalEditable()).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Roadmap" }));
    expect(screen.getByText("Rename")).toBeTruthy();
    expect(screen.getByText("Delete view")).toBeTruthy();
  });

  it("keeps a locked timeline's empty state read-only", async () => {
    features.current = ["bases"];
    fixture.base = baseWith([timelineView("gone"), tableView]);
    renderBaseView();

    expect(
      await screen.findByText(
        "Records will appear here once someone with edit access chooses a date property.",
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create date property" })).toBeNull();
  });

  it("keeps the timeline editable with the feature", async () => {
    await renderTimelineView();
    expect(screen.queryByText(/^Timeline is available/)).toBeNull();
    expect(document.querySelector('[data-timeline-row="new"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Timeline settings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Table properties" })).toBeTruthy();
  });
});

describe("BaseView failed refetch", () => {
  it("keeps the open base when the network drops", async () => {
    fixture.baseError = new Error("Network Error");
    await renderTimelineView();
    expect(screen.queryByText("Failed to load base")).toBeNull();
  });

  it("removes the base once access is denied", () => {
    fixture.baseError = Object.assign(new Error("Forbidden"), { status: 403 });
    renderBaseView();
    expect(screen.getByText("Failed to load base")).toBeTruthy();
    expect(bar()).toBeNull();
  });
});

describe("BaseView loading", () => {
  it("keeps the live title out of the loading skeleton so it mounts once", async () => {
    let titleMounts = 0;
    function LiveTitle() {
      useEffect(() => {
        titleMounts += 1;
      }, []);
      return <h1>Live title</h1>;
    }
    const baseView = () => (
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <MemoryRouter>
            <BaseView
              pageId="base-1"
              titleSlot={<LiveTitle />}
              loadingTitleSlot={<h1>Loading title</h1>}
            />
          </MemoryRouter>
        </MantineProvider>
      </QueryClientProvider>
    );

    fixture.baseLoading = true;
    const { rerender } = render(baseView());
    expect(screen.getByText("Loading title")).toBeTruthy();
    expect(titleMounts).toBe(0);

    fixture.baseLoading = false;
    rerender(baseView());
    await screen.findByText("Live title");
    expect(screen.queryByText("Loading title")).toBeNull();
    expect(titleMounts).toBe(1);
  });
});
