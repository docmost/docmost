import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
const cloud = vi.hoisted(() => ({ current: false }));
const fixture = vi.hoisted(() => ({ base: undefined as unknown, rows: undefined as unknown }));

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
vi.mock("@/lib/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config")>()),
  isCloud: () => cloud.current,
}));
vi.mock("@/ee/base/hooks/use-base-socket", () => ({ useBaseSocket: () => {} }));
vi.mock("@/ee/base/queries/base-query", () => ({
  useBaseQuery: () => ({ data: fixture.base, isLoading: false, error: null }),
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
vi.mock("@/ee/base/components/row-detail-modal/row-detail-modal", () => ({
  RowDetailModal: () => null,
}));
vi.mock("@/features/page/trash/components/deleted-page-banner", () => ({
  DeletedPageBanner: () => null,
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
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
  restorePointerCapture,
  stubPointerEvents,
} from "./timeline/pointer-test-utils";
import {
  restoreScrollerLayout,
  stubScrollerLayout,
} from "./timeline/scroller-layout-test-utils";

const timelineView = {
  id: "v1",
  pageId: "base-1",
  name: "Roadmap",
  type: "timeline",
  position: "a0",
  config: { timeline: { datePropertyId: "due" } },
} as unknown as IBaseView;
const base = {
  id: "base-1",
  spaceId: "space-1",
  name: "Plan",
  properties: [
    { id: "title", pageId: "base-1", name: "Title", type: "text", position: "a0", typeOptions: {}, isPrimary: true },
    { id: "due", pageId: "base-1", name: "Due", type: "date", position: "a1", typeOptions: {}, isPrimary: false },
  ],
  views: [timelineView],
} as unknown as IBase;
const row = (id: string, cells: Record<string, unknown>) =>
  ({ id, pageId: "base-1", cells, position: id }) as unknown as IBaseRow;
fixture.base = base;
fixture.rows = {
  pages: [{ items: [row("r1", { title: "Launch", due: { start: "2026-11-20", end: "2026-11-24" } }), row("r2", { title: "Someday" })] }],
  pageParams: [null],
};

const bar = () => document.querySelector<HTMLElement>('[data-timeline-bar="r1"]');

async function renderTimelineView() {
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <MemoryRouter>
          <BaseView pageId="base-1" />
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(bar()).not.toBeNull(), { timeout: 5000 });
}

beforeEach(() => {
  features.current = ["bases", "bases:timeline"];
  cloud.current = false;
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

    expect(screen.getByText(/^Timeline is available in the Docmost Enterprise edition\./)).toBeTruthy();
    expect(bar()!.querySelector("[data-timeline-handle]")).toBeNull();
    expect(document.querySelector('[data-timeline-row="new"]')).toBeNull();
    expect(document.querySelector("[data-timeline-creatable]")).toBeNull();

    const left = bar()!.style.left;
    dragPointer(bar()!, 500, 620);
    expect(bar()!.style.left).toBe(left);
    expect(updateRow).not.toHaveBeenCalled();

    expect(screen.queryByRole("button", { name: "Timeline settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bar properties" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Table properties" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add view" })).toBeTruthy();
  });

  it("names the Business plan on cloud", async () => {
    features.current = ["bases"];
    cloud.current = true;
    await renderTimelineView();
    expect(screen.getByText(/^Timeline is available on the Business plan\./)).toBeTruthy();
  });

  it("keeps the timeline editable with the feature", async () => {
    await renderTimelineView();
    expect(screen.queryByText(/^Timeline is available/)).toBeNull();
    expect(document.querySelector('[data-timeline-row="new"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Timeline settings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Table properties" })).toBeTruthy();
  });
});
