import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Table } from "@tanstack/react-table";
import type { IBase, IBaseRow, IBaseView } from "@/ee/base/types/base.types";

const editable = vi.hoisted(() => ({ current: true }));
const features = vi.hoisted(() => ({ current: [] as string[] }));

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
    i18n: { language: "en-US" },
  }),
}));
vi.mock("@/ee/base/context/base-editable", () => ({
  useBaseEditable: () => editable.current,
}));
vi.mock("@/ee/hooks/use-feature", () => ({
  useHasFeature: (feature: string) => features.current.includes(feature),
}));
vi.mock("@/ee/security/hooks/use-export-disabled", () => ({
  useExportDisabled: () => ({ exportDisabled: false, exportDisabledLabel: null }),
}));
vi.mock("@/ee/security/hooks/use-disable-print", () => ({ useDisablePrint: () => {} }));
vi.mock("@/ee/base/components/views/view-tabs", () => ({ ViewTabs: () => null }));

import { queryClient } from "@/main.tsx";
import { BaseToolbar } from "./base-toolbar";

function stubMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const view = { id: "view-1", pageId: "base-1", name: "Table", type: "table", config: {} } as unknown as IBaseView;
const timelineView = {
  id: "view-2",
  pageId: "base-1",
  name: "Timeline",
  type: "timeline",
  config: { timeline: { datePropertyId: "due" } },
} as unknown as IBaseView;
const kanbanView = { id: "view-3", pageId: "base-1", name: "Kanban", type: "kanban", config: {} } as unknown as IBaseView;
const base = { id: "base-1", spaceId: "space-1", name: "Plan", properties: [], views: [view] } as unknown as IBase;

const table = {
  getAllLeafColumns: () => [],
  getState: () => ({ columnVisibility: {} }),
} as unknown as Table<IBaseRow>;

function renderToolbar(activeView: IBaseView = view) {
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <BaseToolbar
          base={base}
          activeView={activeView}
          views={[activeView]}
          table={table}
          onViewChange={vi.fn()}
          onPersistViewConfig={vi.fn()}
          onDraftSortsChange={vi.fn()}
          onDraftFiltersChange={vi.fn()}
        />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  features.current = ["bases", "bases:timeline"];
  stubMatchMedia();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("BaseToolbar", () => {
  it("allows a viewer to export the base", () => {
    editable.current = false;
    renderToolbar();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeTruthy();
  });

  it("names the grid toolbar's icon buttons", () => {
    editable.current = true;
    renderToolbar();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sort" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide properties" })).toBeTruthy();
  });

  it("keeps the Filter name while a filter is active", () => {
    editable.current = true;
    const filtered = {
      ...view,
      config: { filter: { op: "and", children: [{ propertyId: "title", op: "isNotEmpty" }] } },
    } as unknown as IBaseView;
    renderToolbar(filtered);
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
  });

  it("gives a timeline's editors its settings and bar properties instead of Hide properties", () => {
    editable.current = true;
    renderToolbar(timelineView);
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sort" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Timeline settings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bar properties" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hide properties" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Bar properties" }));
    expect(screen.getByText("Bar properties")).toBeTruthy();
  });

  it("gives a timeline's viewers Filter and Sort only", () => {
    editable.current = false;
    renderToolbar(timelineView);
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sort" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Timeline settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bar properties" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hide properties" })).toBeNull();
  });

  it("keeps a locked timeline's settings and bar properties from editors", () => {
    editable.current = true;
    features.current = ["bases"];
    renderToolbar(timelineView);
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sort" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import CSV" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Timeline settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bar properties" })).toBeNull();
  });

  it("keeps Card properties on a kanban", () => {
    editable.current = true;
    renderToolbar(kanbanView);
    fireEvent.click(screen.getByRole("button", { name: "Card properties" }));
    expect(screen.getByText("Card properties")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bar properties" })).toBeNull();
  });
});
