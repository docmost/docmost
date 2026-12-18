import { useMemo } from "react";
import { MantineProvider } from "@mantine/core";
import { InfiniteData, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseProperty, IBaseRow, IBaseView } from "@/ee/base/types/base.types";
import type { IBaseRowsPage } from "@/ee/base/services/base-service";

vi.hoisted(() => {
  const warn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (String(args[0]).startsWith("[DEPRECATED] atomFamily")) return;
    warn(...args);
  };
});
const viewer = vi.hoisted(() => ({
  current: { timeZone: "UTC", weekStart: 1, today: "2026-11-28" },
}));
const openRow = vi.hoisted(() => vi.fn());
const updateTimelineConfig = vi.hoisted(() => vi.fn());
const cardFieldRenders = vi.hoisted(() => ({ count: 0 }));
const dependencyLayouts = vi.hoisted(() => ({ count: 0 }));
const announce = vi.hoisted(() => vi.fn());
const notifications = vi.hoisted(() => ({ show: vi.fn(), update: vi.fn(), hide: vi.fn() }));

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
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => viewer.current,
}));
vi.mock("@/ee/base/hooks/use-row-detail-modal", () => ({
  useRowDetailModal: () => ({ openRowId: null, openRow, closeRow: vi.fn() }),
}));
vi.mock("@/ee/base/queries/base-view-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ee/base/queries/base-view-query")>()),
  useUpdateTimelineConfig: () => updateTimelineConfig,
}));
vi.mock("@/ee/base/components/kanban/card-field/card-field", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/ee/base/components/kanban/card-field/card-field")>();
  const { createElement } = await import("react");
  return {
    ...actual,
    CardField: (props: Parameters<typeof actual.CardField>[0]) => {
      cardFieldRenders.count += 1;
      return createElement(actual.CardField, props);
    },
  };
});
vi.mock("@/ee/base/services/timeline-dependencies", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ee/base/services/timeline-dependencies")>();
  return {
    ...actual,
    layoutDependencies: (...args: Parameters<typeof actual.layoutDependencies>) => {
      dependencyLayouts.count += 1;
      return actual.layoutDependencies(...args);
    },
  };
});
vi.mock("@mantine/notifications", () => ({ notifications }));
vi.mock("@atlaskit/pragmatic-drag-and-drop-live-region", () => ({ announce }));
vi.mock("@/ee/base/services/base-relation-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ee/base/services/base-relation-service")>()),
  updateRelationLinks: vi.fn(),
}));
vi.mock("@/ee/base/services/base-service", () => ({
  listRows: vi.fn(),
  createRow: vi.fn(),
  updateRow: vi.fn(),
  rescheduleRow: vi.fn(),
  undoReschedule: vi.fn(),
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
}));

import { getDefaultStore } from "jotai";
import { queryClient } from "@/main.tsx";
import { createProperty, createRow, rescheduleRow, undoReschedule, updateRow } from "@/ee/base/services/base-service";
import { updateRelationLinks } from "@/ee/base/services/base-relation-service";
import { flattenRows } from "@/ee/base/queries/base-row-query";
import { timelineLocalSettingsAtomFamily } from "@/ee/base/atoms/base-atoms";
import { ymdToDay } from "@/ee/base/services/timeline-scale";
import { BaseTimeline, type BaseTimelineProps } from "./base-timeline";
import {
  dragPointer,
  movePointer,
  pointer,
  press,
  releasePointer,
  restorePointerCapture,
  stubPointerEvents,
} from "./pointer-test-utils";
import {
  restoreScrollerLayout,
  setScrollerWidth,
  stubScrollerLayout,
} from "./scroller-layout-test-utils";

const TODAY = ymdToDay("2026-11-28");
const SCROLLER_WIDTH = 1000;
const SCROLLER_HEIGHT = 600;
const TABLE_WIDTH = 240 + 160;
const TRACK_VIEWPORT = SCROLLER_WIDTH - TABLE_WIDTH;
const MONTH_ORIGIN = TODAY - 730;

const base = {
  id: "base-1",
  properties: [
    { id: "title", pageId: "base-1", name: "Title", type: "text", position: "a0", typeOptions: {}, isPrimary: true },
    { id: "due", pageId: "base-1", name: "Due", type: "date", position: "a1", typeOptions: {}, isPrimary: false },
    {
      id: "status",
      pageId: "base-1",
      name: "Status",
      type: "select",
      position: "a2",
      typeOptions: { choices: [{ id: "doing", name: "Doing", color: "blue" }] },
      isPrimary: false,
    },
    { id: "owner", pageId: "base-1", name: "Owner", type: "text", position: "a3", typeOptions: {}, isPrimary: false },
    { id: "finish", pageId: "base-1", name: "Finish", type: "date", position: "a4", typeOptions: {}, isPrimary: false },
    { id: "created", pageId: "base-1", name: "Created", type: "createdAt", position: "a5", typeOptions: {}, isPrimary: false },
  ],
  views: [],
} as unknown as IBase;

const timelineView = (timeline: Record<string, unknown> = {}) =>
  ({
    id: "v1",
    pageId: "base-1",
    name: "Timeline",
    type: "timeline",
    config: { timeline: { datePropertyId: "due", tablePropertyIds: ["status"], ...timeline } },
  }) as unknown as IBaseView;

const row = (id: string, cells: Record<string, unknown>) =>
  ({ id, pageId: "base-1", cells, position: id }) as unknown as IBaseRow;

const launch = row("r1", {
  title: "Launch",
  due: { start: "2026-11-20", end: "2026-11-24" },
  status: "doing",
});
const someday = row("r2", { title: "Someday" });

const scrollTo = vi.fn(function (this: HTMLElement, options: ScrollToOptions) {
  if (options.left !== undefined) this.scrollLeft = options.left;
  if (options.top !== undefined) this.scrollTop = options.top;
});

let frames: FrameRequestCallback[] = [];

function flushFrames() {
  act(() => {
    const queued = frames;
    frames = [];
    queued.forEach((frame) => frame(0));
  });
}

const withProviders = (children: React.ReactNode) => (
  <QueryClientProvider client={queryClient}>
    <MantineProvider env="test">
      <MemoryRouter>{children}</MemoryRouter>
    </MantineProvider>
  </QueryClientProvider>
);

function renderTimeline(props: Partial<BaseTimelineProps> = {}) {
  const onFetchNextPage = vi.fn();
  const timeline = (next: Partial<BaseTimelineProps>) =>
    withProviders(
      <BaseTimeline
        base={base}
        view={timelineView()}
        pageId="base-1"
        rows={[launch, someday]}
        hasNextPage={false}
        isFetchingNextPage={false}
        onFetchNextPage={onFetchNextPage}
        editable
        {...props}
        {...next}
      />,
    );
  const view = render(timeline({}));
  return { onFetchNextPage, rerender: (next: Partial<BaseTimelineProps>) => view.rerender(timeline(next)) };
}

const ROWS_KEY = ["base-rows", "base-1"];

function setCachedRows(rows: IBaseRow[]) {
  queryClient.setQueryData<InfiniteData<IBaseRowsPage>>(ROWS_KEY, {
    pages: [{ items: rows } as unknown as IBaseRowsPage],
    pageParams: [null],
  });
}

function CachedTimeline(props: Partial<BaseTimelineProps>) {
  const { data } = useQuery<InfiniteData<IBaseRowsPage>>({
    queryKey: ROWS_KEY,
    queryFn: () => new Promise(() => {}),
    staleTime: Infinity,
  });
  const rows = useMemo(() => flattenRows(data), [data]);
  return (
    <BaseTimeline
      base={base}
      view={timelineView()}
      pageId="base-1"
      rows={rows}
      hasNextPage={false}
      isFetchingNextPage={false}
      onFetchNextPage={vi.fn()}
      editable
      {...props}
    />
  );
}

function renderCachedTimeline(props: Partial<BaseTimelineProps> = {}) {
  setCachedRows([launch, someday]);
  render(withProviders(<CachedTimeline {...props} />));
}

const LAUNCH_LEFT = (ymdToDay("2026-11-20") - MONTH_ORIGIN) * 40;
const TODAY_LEFT = (TODAY - MONTH_ORIGIN) * 40;
const updateCalls = () => vi.mocked(updateRow).mock.calls.map(([data]) => data);

const scroller = () => document.querySelector<HTMLElement>("[data-timeline-scroller]")!;
const canvasVar = (name: string) =>
  document.querySelector<HTMLElement>("[data-timeline-axis]")!.parentElement!.style.getPropertyValue(name);
const bar = (rowId: string) => document.querySelector<HTMLElement>(`[data-timeline-bar="${rowId}"]`);
const leftOf = (rowId: string) => bar(rowId)!.style.left;
const trackOf = (rowId: string) =>
  document.querySelector<HTMLElement>(`[data-timeline-row="${rowId}"] > :last-child`)!;
const placeholderIn = (rowId: string) =>
  trackOf(rowId).querySelector<HTMLElement>("[data-timeline-placeholder]");
const handlesOf = (rowId: string) =>
  Array.from(bar(rowId)!.querySelectorAll("[data-timeline-handle]")).map((el) =>
    el.getAttribute("data-timeline-handle"),
  );
const axisRange = () => document.querySelector<HTMLElement>("[data-timeline-axis-range]");
const lines = () =>
  Array.from(document.querySelectorAll("[data-timeline-row]")).map((el) =>
    el.getAttribute("data-timeline-row"),
  );

function scrollHorizontally(left: number) {
  act(() => {
    scroller().scrollLeft = left;
    scroller().dispatchEvent(new Event("scroll"));
  });
  flushFrames();
}

beforeEach(() => {
  queryClient.clear();
  localStorage.clear();
  openRow.mockReset();
  updateTimelineConfig.mockReset();
  announce.mockReset();
  vi.mocked(createProperty).mockReset();
  vi.mocked(createRow).mockReset();
  vi.mocked(updateRow).mockReset();
  vi.mocked(rescheduleRow).mockReset();
  vi.mocked(undoReschedule).mockReset();
  Object.values(notifications).forEach((fn) => fn.mockReset());
  vi.mocked(updateRelationLinks).mockReset();
  vi.mocked(updateRelationLinks).mockResolvedValue({ preview: { count: 0, rows: [] } });
  vi.mocked(updateRow).mockImplementation(async (data) => ({
    ...launch,
    id: data.rowId,
    cells: data.cells,
  }));
  scrollTo.mockClear();
  cardFieldRenders.count = 0;
  dependencyLayouts.count = 0;
  getDefaultStore().set(timelineLocalSettingsAtomFamily("v1"), {});
  frames = [];
  viewer.current = { timeZone: "UTC", weekStart: 1, today: "2026-11-28" };
  stubScrollerLayout(SCROLLER_WIDTH, SCROLLER_HEIGHT);
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: scrollTo });
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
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
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollTo;
  restorePointerCapture();
  vi.unstubAllGlobals();
});

describe("BaseTimeline", () => {
  it("draws one line per row and a new-row line for editors", () => {
    renderTimeline();
    expect(lines()).toEqual(["r1", "r2", "new"]);
    expect(document.querySelector("[data-timeline-axis]")).not.toBeNull();
  });

  it("gives viewers no new-row line", () => {
    renderTimeline({ editable: false });
    expect(lines()).toEqual(["r1", "r2"]);
    expect(screen.queryByRole("button", { name: "New" })).toBeNull();
  });

  it("places a dated row's bar at its days and draws none for an undated row", () => {
    renderTimeline();
    const launchBar = bar("r1")!;
    expect(launchBar.style.left).toBe(`${(ymdToDay("2026-11-20") - MONTH_ORIGIN) * 40}px`);
    expect(launchBar.style.width).toBe(`${5 * 40}px`);
    expect(launchBar.hasAttribute("data-clipped-start")).toBe(false);
    expect(launchBar.hasAttribute("data-clipped-end")).toBe(false);
    expect(launchBar.getAttribute("aria-label")).toMatch(/^Open Launch, /);
    expect(bar("r2")).toBeNull();
  });

  it("formats a bar's start and end each by its own property", () => {
    const deadline = {
      id: "deadline",
      pageId: "base-1",
      name: "Deadline",
      type: "date",
      position: "a6",
      typeOptions: { includeTime: true },
      isPrimary: false,
    };
    const withDeadline = { ...base, properties: [...base.properties, deadline] } as unknown as IBase;
    const timed = row("r1", {
      title: "Launch",
      due: { start: "2026-11-20" },
      deadline: { start: "2026-11-24T15:00:00.000Z" },
    });
    renderTimeline({
      base: withDeadline,
      view: timelineView({ endPropertyId: "deadline" }),
      rows: [timed],
    });

    expect(bar("r1")!.getAttribute("aria-label")).toMatch(
      /^Open Launch, Nov 20, 2026 → Nov 24, 2026, 3:00\sPM$/,
    );
  });

  it("draws a bar no wider than the rendered window and marks the ends it cuts", () => {
    const decade = row("r4", { title: "Decade", due: { start: "2020-01-01", end: "2030-12-31" } });
    const longAgo = row("r5", { title: "Long ago", due: { start: "2020-01-01" } });
    renderTimeline({ view: timelineView({ zoom: "hours" }), rows: [decade, longAgo] });

    const decadeBar = bar("r4")!;
    expect(decadeBar.style.left).toBe("0px");
    expect(decadeBar.style.width).toBe(`${2 * 14 * 6912}px`);
    expect(decadeBar.hasAttribute("data-clipped-start")).toBe(true);
    expect(decadeBar.hasAttribute("data-clipped-end")).toBe(true);
    expect(decadeBar.querySelector("[data-timeline-handle]")).toBeNull();
    expect(decadeBar.getAttribute("aria-label")).toContain("2020");
    expect(bar("r5")).toBeNull();
    expect(screen.getByRole("button", { name: "Scroll to Long ago" })).toBeTruthy();

    fireEvent.pointerEnter(decadeBar, pointer(500));
    expect(axisRange()!.style.left).toBe("0px");
    expect(axisRange()!.style.width).toBe(`${2 * 14 * 6912}px`);
    expect(within(axisRange()!).getByText("Jan 1")).toBeTruthy();
    expect(within(axisRange()!).getByText("Dec 31")).toBeTruthy();
  });

  it("opens the row from its bar by click and by keyboard", () => {
    renderTimeline();
    fireEvent.click(bar("r1")!);
    expect(openRow).toHaveBeenLastCalledWith("r1");
    fireEvent.keyDown(bar("r1")!, { key: "Enter" });
    expect(openRow).toHaveBeenCalledTimes(2);
  });

  it("lists the title and the chosen table columns and opens a row from its title", () => {
    renderTimeline();
    const header = document.querySelector<HTMLElement>("[data-timeline-table]")!;
    expect(within(header).getByText("Title")).toBeTruthy();
    expect(within(header).getByText("Status")).toBeTruthy();
    expect(within(header).queryByText("Owner")).toBeNull();

    const launchLine = document.querySelector<HTMLElement>('[data-timeline-row="r1"]')!;
    expect(within(launchLine).getByText("Doing")).toBeTruthy();
    fireEvent.click(within(launchLine).getByRole("button", { name: "Launch" }));
    expect(openRow).toHaveBeenLastCalledWith("r1");
  });

  it("draws the table panel down to the bottom of the timeline", () => {
    renderTimeline();
    const panel = document.querySelector<HTMLElement>("[data-timeline-panel]")!;
    expect(panel.parentElement!.style.height).toBe(`${SCROLLER_HEIGHT - 52}px`);
  });

  it.each([
    ["no columns", {}, "280px"],
    ["one column", { tablePropertyIds: ["status"] }, "400px"],
    ["two columns", { tablePropertyIds: ["status", "owner"] }, "560px"],
    ["three columns", { tablePropertyIds: ["status", "owner", "due"] }, "560px"],
    ["a stored width", { tablePropertyIds: ["status", "owner"], tableWidth: 300 }, "300px"],
  ])("sizes the table for %s", (_name, timeline, width) => {
    renderTimeline({ view: timelineView({ tablePropertyIds: [], ...timeline }) });
    expect(canvasVar("--timeline-table-width")).toBe(width);
  });

  it("caps the table at 60% of the timeline and keeps the title column at least 200px", () => {
    setScrollerWidth(800);
    renderTimeline({ view: timelineView({ tablePropertyIds: ["status", "owner"] }) });
    expect(canvasVar("--timeline-table-width")).toBe("480px");
    expect(canvasVar("--timeline-table-columns")).toBe("minmax(min(200px, 100%), 1fr) 160px 160px");
  });

  it("hides the table when the view says so", () => {
    renderTimeline({ view: timelineView({ showTable: false }) });
    expect(document.querySelector("[data-timeline-table]")).toBeNull();
    expect(document.querySelector("[data-timeline-panel]")).toBeNull();
    expect(screen.getByRole("button", { name: "Show table" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "New" })).toBeTruthy();
  });

  it("saves hiding the table for editors and keeps it local for viewers", () => {
    renderTimeline();
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ showTable: false });
    cleanup();

    renderTimeline({ editable: false });
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-timeline-table]")).toBeNull();
  });

  it("starts with the table hidden on a narrow timeline and keeps toggling it local", () => {
    setScrollerWidth(375);
    renderTimeline();
    expect(document.querySelector("[data-timeline-table]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));
    expect(document.querySelector("[data-timeline-table]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(document.querySelector("[data-timeline-table]")).toBeNull();
    expect(updateTimelineConfig).not.toHaveBeenCalled();
  });

  it("uses the saved table choice on a wide timeline", () => {
    setScrollerWidth(1200);
    renderTimeline();
    expect(document.querySelector("[data-timeline-table]")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ showTable: false });
  });

  it("shows the empty state when the date property is gone", () => {
    renderTimeline({ view: timelineView({ datePropertyId: "gone" }) });
    expect(screen.getByText("This timeline's date property is no longer available.")).toBeTruthy();
    expect(document.querySelector("[data-timeline-scroller]")).toBeNull();
  });

  it("drops the stored end date when the empty state picks it as the start", () => {
    renderTimeline({ view: timelineView({ datePropertyId: "gone", endPropertyId: "finish" }) });
    const pick = (name: string) => {
      fireEvent.click(screen.getByRole("combobox", { name: "Timeline by" }));
      fireEvent.click(screen.getByRole("option", { name }));
    };

    pick("Due");
    expect(updateTimelineConfig).toHaveBeenLastCalledWith({ datePropertyId: "due" });
    pick("Finish");
    expect(updateTimelineConfig).toHaveBeenLastCalledWith({ datePropertyId: "finish", endPropertyId: null });
  });

  it("asks for the next page once when scrolling nears the end", () => {
    const many = Array.from({ length: 100 }, (_, i) => row(`row-${i}`, { title: `Row ${i}` }));
    const { onFetchNextPage } = renderTimeline({ rows: many, hasNextPage: true });
    expect(onFetchNextPage).not.toHaveBeenCalled();

    act(() => {
      scroller().scrollTop = 52 + 101 * 37 - SCROLLER_HEIGHT;
      scroller().dispatchEvent(new Event("scroll"));
    });
    expect(onFetchNextPage).toHaveBeenCalledTimes(1);

    act(() => {
      scroller().scrollTop -= 37;
      scroller().dispatchEvent(new Event("scroll"));
    });
    expect(onFetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("retries a failed next page when the user returns to the loaded boundary", () => {
    const many = Array.from({ length: 100 }, (_, i) => row(`row-${i}`, { title: `Row ${i}` }));
    const { onFetchNextPage } = renderTimeline({ rows: many, hasNextPage: true });
    const bottom = 52 + 101 * 37 - SCROLLER_HEIGHT;
    for (const top of [bottom, 0, bottom]) {
      act(() => {
        scroller().scrollTop = top;
        scroller().dispatchEvent(new Event("scroll"));
      });
    }
    expect(onFetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("lists the eight zooms and saves an editor's choice", () => {
    renderTimeline();
    fireEvent.click(screen.getByRole("button", { name: "Zoom: Month" }));
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual([
      "Hours",
      "Day",
      "Week",
      "2 weeks",
      "Month",
      "Quarter",
      "Year",
      "5 years",
    ]);
    expect(items[4].getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Week" }));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ zoom: "week" });
  });

  it("keeps a viewer's zoom choice local", () => {
    renderTimeline({ editable: false });
    fireEvent.click(screen.getByRole("button", { name: "Zoom: Month" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Week" }));

    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Zoom: Week" })).toBeTruthy();
    expect(bar("r1")!.style.width).toBe(`${5 * 180}px`);
  });

  it("keeps a viewer's zoom and table choice when the timeline remounts, and not for editors", () => {
    renderTimeline({ editable: false });
    fireEvent.click(screen.getByRole("button", { name: "Zoom: Month" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Week" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    cleanup();

    renderTimeline({ editable: false });
    expect(screen.getByRole("button", { name: "Zoom: Week" })).toBeTruthy();
    expect(document.querySelector("[data-timeline-table]")).toBeNull();
    cleanup();

    renderTimeline();
    expect(screen.getByRole("button", { name: "Zoom: Month" })).toBeTruthy();
    expect(document.querySelector("[data-timeline-table]")).not.toBeNull();
  });

  it("re-renders no row while horizontal scrolling leaves every row's off-screen side alone", () => {
    const kickoff = row("r3", { title: "Kickoff", due: { start: "2026-01-10" }, status: "doing" });
    const view = {
      ...timelineView(),
      config: {
        visiblePropertyIds: ["status"],
        timeline: { datePropertyId: "due", tablePropertyIds: ["status"] },
      },
    } as unknown as IBaseView;
    renderTimeline({ view, rows: [launch, someday, kickoff] });
    const start = scroller().scrollLeft;
    expect(cardFieldRenders.count).toBeGreaterThan(0);
    cardFieldRenders.count = 0;

    scrollHorizontally(start + 40);
    scrollHorizontally(start - 40);
    expect(cardFieldRenders.count).toBe(0);

    scrollHorizontally(start + 2_000);
    expect(cardFieldRenders.count).toBeGreaterThan(0);
  });

  it("scrolls back to today", () => {
    renderTimeline();
    scrollHorizontally(20_000);

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(scrollTo).toHaveBeenLastCalledWith({
      left: (TODAY + 0.5 - MONTH_ORIGIN) * 40 - TRACK_VIEWPORT / 2,
      behavior: "smooth",
    });
  });

  it("points at a bar that is off screen and scrolls to it", () => {
    const early = row("r3", { title: "Kickoff", due: { start: "2026-01-10" } });
    renderTimeline({ rows: [launch, early] });
    expect(screen.queryByRole("button", { name: "Scroll to Launch" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Scroll to Kickoff" }));
    expect(scrollTo).toHaveBeenLastCalledWith({
      left: expect.closeTo((ymdToDay("2026-01-10") - MONTH_ORIGIN) * 40 - 32, 6),
      behavior: "smooth",
    });
  });

  it("creates a row without dates from the new-row line and opens it", async () => {
    const created = row("r9", {});
    vi.mocked(createRow).mockResolvedValue(created);
    renderTimeline();

    fireEvent.click(screen.getByRole("button", { name: "New" }));

    await waitFor(() => expect(openRow).toHaveBeenCalledWith("r9"));
    expect(vi.mocked(createRow).mock.calls[0][0]).toMatchObject({ pageId: "base-1" });
    expect(vi.mocked(createRow).mock.calls[0][0]).not.toHaveProperty("cells");
    expect(queryClient.getQueryData(["base-row", "base-1", "r9"])).toBe(created);
  });
});

describe("BaseTimeline interactions", () => {
  it("shows the insertion line and reorders when a bar drag starts vertically", () => {
    const onRowReorder = vi.fn();
    renderTimeline({ onRowReorder });
    const source = bar("r1")!;
    press(source, 500, { clientY: 70 });
    movePointer(source, 503, { clientY: 72 });
    movePointer(source, 501, { clientY: 81 });
    movePointer(document.body, 620, { clientY: 119 });
    const line = document.querySelector<HTMLElement>("[data-timeline-row-drop]")!;
    expect(line.hidden).toBe(false);
    expect(line.style.top).toBe("74px");
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);
    releasePointer(scroller(), 620, { clientY: 119 });
    fireEvent.click(source);
    expect(onRowReorder).toHaveBeenCalledExactlyOnceWith("r1", "r2", "below");
    expect(line.isConnected).toBe(false);
    expect(openRow).not.toHaveBeenCalled();
    expect(updateRow).not.toHaveBeenCalled();
    expect(rescheduleRow).not.toHaveBeenCalled();
  });

  it("keeps a horizontal drag on the date axis even when it ends over another row", async () => {
    const onRowReorder = vi.fn();
    renderTimeline({ onRowReorder });
    const source = bar("r1")!;
    press(source, 500, { clientY: 70 });
    movePointer(source, 501, { clientY: 74 });
    movePointer(source, 512, { clientY: 71 });
    movePointer(source, 540, { clientY: 119 });
    releasePointer(source, 540, { clientY: 119 });
    await waitFor(() => expect(updateRow).toHaveBeenCalledTimes(1));
    expect(onRowReorder).not.toHaveBeenCalled();
  });

  it("ignores a drop in the same slot, outside the canvas, or after Escape", () => {
    const onRowReorder = vi.fn();
    renderTimeline({ onRowReorder });
    const source = bar("r1")!;
    for (const y of [95, 620]) {
      press(source, 500, { clientY: 70 });
      movePointer(source, 500, { clientY: y });
      releasePointer(source, 500, { clientY: y });
    }
    press(source, 500, { clientY: 70 });
    movePointer(source, 500, { clientY: 119 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector("[data-timeline-row-drop]")).toBeNull();
    releasePointer(scroller(), 500, { clientY: 119 });
    expect(onRowReorder).not.toHaveBeenCalled();
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("does not open or move a bar when a short diagonal drag returns to its starting point", () => {
    const onRowReorder = vi.fn();
    renderTimeline({ onRowReorder });
    const source = bar("r1")!;
    press(source, 500, { clientY: 70 });
    movePointer(source, 504, { clientY: 75 });
    releasePointer(source, 500, { clientY: 70 });
    fireEvent.click(source);
    expect(openRow).not.toHaveBeenCalled();
    expect(onRowReorder).not.toHaveBeenCalled();
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("enables vertical moves for editors in manual order, including on a system date", () => {
    const onRowReorder = vi.fn();
    const tasks = [someday, { ...launch, createdAt: "2026-11-20T10:00:00.000Z" }];
    const view = timelineView({ datePropertyId: "created" });
    const { rerender } = renderTimeline({ view, rows: tasks, editable: false, onRowReorder });
    function moveUp() {
      const source = bar("r1")!;
      press(source, 500, { clientY: 108 });
      movePointer(source, 500, { clientY: 60 });
      releasePointer(source, 500, { clientY: 60 });
    }
    moveUp();
    const sorted = { ...view, config: { ...view.config, sorts: [{ propertyId: "title", direction: "asc" as const }] } };
    rerender({ editable: true, view: sorted });
    moveUp();
    expect(onRowReorder).not.toHaveBeenCalled();
    rerender({ editable: true, view });
    moveUp();
    expect(onRowReorder).toHaveBeenCalledExactlyOnceWith("r1", "r2", "above");
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("waits for the next row before dropping at the end of a partially loaded page", () => {
    const onRowReorder = vi.fn();
    const { rerender } = renderTimeline({ onRowReorder, hasNextPage: true });
    const source = bar("r1")!;
    press(source, 500, { clientY: 70 });
    movePointer(source, 500, { clientY: 119 });
    expect(document.querySelector<HTMLElement>("[data-timeline-row-drop]")!.hidden).toBe(true);
    rerender({ rows: [launch, someday, row("r3", {})] });
    releasePointer(scroller(), 500, { clientY: 119 });
    expect(onRowReorder).toHaveBeenCalledExactlyOnceWith("r1", "r2", "below");
  });

  it("drags a bar three days later and saves both dates", async () => {
    renderTimeline();
    press(bar("r1")!, 500);
    movePointer(bar("r1")!, 620);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 120}px`);
    releasePointer(bar("r1")!, 620);
    fireEvent.click(bar("r1")!);
    expect(openRow).not.toHaveBeenCalled();

    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(updateCalls()).toEqual([
      expect.objectContaining({
        pageId: "base-1",
        rowId: "r1",
        cells: { due: { start: "2026-11-23", end: "2026-11-27" } },
      }),
    ]);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Moved Launch to /));
  });

  it("drags the end of a bar and saves only a later end", async () => {
    const twoDates = row("r1", {
      title: "Launch",
      due: { start: "2026-11-20" },
      finish: { start: "2026-11-24" },
    });
    renderTimeline({ view: timelineView({ endPropertyId: "finish" }), rows: [twoDates, someday] });
    expect(handlesOf("r1")).toEqual(["start", "end"]);
    const end = bar("r1")!.querySelector('[data-timeline-handle="end"]')!;
    press(end, 500);
    movePointer(end, 580);
    expect(bar("r1")!.style.width).toBe(`${7 * 40}px`);
    releasePointer(end, 580);

    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(updateCalls()).toEqual([
      expect.objectContaining({ rowId: "r1", cells: { finish: { start: "2026-11-26" } } }),
    ]);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Resized Launch to /));
  });

  it("opens the row when the pointer moves less than 3 px", () => {
    renderTimeline();
    press(bar("r1")!, 500);
    movePointer(bar("r1")!, 502);
    releasePointer(bar("r1")!, 502);
    fireEvent.click(bar("r1")!);

    expect(openRow).toHaveBeenCalledWith("r1");
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("cancels a drag on Escape and puts the bar back", () => {
    renderTimeline();
    press(bar("r1")!, 500);
    movePointer(bar("r1")!, 620);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);

    releasePointer(bar("r1")!, 620);
    fireEvent.click(bar("r1")!);
    expect(updateRow).not.toHaveBeenCalled();
    expect(openRow).not.toHaveBeenCalled();
  });

  it("ignores touch pointers for dragging", () => {
    renderTimeline();
    press(bar("r1")!, 500, { pointerType: "touch" });
    movePointer(bar("r1")!, 620, { pointerType: "touch" });
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);
    releasePointer(bar("r1")!, 620, { pointerType: "touch" });
    fireEvent.click(bar("r1")!);

    expect(openRow).toHaveBeenCalledWith("r1");
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("reverts the bar and the axis when the update fails", async () => {
    vi.mocked(updateRow).mockRejectedValue(
      Object.assign(new Error("Request failed with status code 403"), {
        isAxiosError: true,
        response: { status: 403, data: { message: "Forbidden" } },
      }),
    );
    renderCachedTimeline();
    dragPointer(bar("r1")!, 500, 620);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 120}px`);
    expect(within(axisRange()!).getByText("Nov 23")).toBeTruthy();

    await waitFor(() => expect(updateRow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`));
    expect(axisRange()!.style.left).toBe(`${LAUNCH_LEFT}px`);
    expect(within(axisRange()!).getByText("Nov 20")).toBeTruthy();
    expect(within(axisRange()!).getByText("Nov 24")).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();
  });

  it("keeps the drag preview when the row changes mid-drag", async () => {
    const { rerender } = renderTimeline();
    press(bar("r1")!, 500);
    movePointer(bar("r1")!, 620);
    const moved = { ...launch, cells: { ...launch.cells, due: { start: "2026-12-01", end: "2026-12-05" } } };
    rerender({ rows: [moved, someday] });
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 120}px`);

    movePointer(bar("r1")!, 660);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 160}px`);
    releasePointer(bar("r1")!, 660);

    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(updateCalls()).toEqual([
      expect.objectContaining({ rowId: "r1", cells: { due: { start: "2026-11-24", end: "2026-11-28" } } }),
    ]);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 160}px`);
  });

  it("shows a dashed placeholder at the hovered day of an undated row and saves that day on click", async () => {
    renderTimeline();
    fireEvent.pointerMove(trackOf("r2"), pointer(700));
    expect(placeholderIn("r2")!.style.left).toBe(`${TODAY_LEFT}px`);
    expect(placeholderIn("r2")!.style.width).toBe("40px");
    expect(placeholderIn("r1")).toBeNull();

    press(trackOf("r2"), 700);
    releasePointer(trackOf("r2"), 700);

    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(updateCalls()).toEqual([
      expect.objectContaining({ rowId: "r2", cells: { due: { start: "2026-11-28" } } }),
    ]);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Scheduled Someday for /));
  });

  it("saves the dragged range on an undated row", async () => {
    renderTimeline();
    press(trackOf("r2"), 700);
    movePointer(trackOf("r2"), 780);
    expect(placeholderIn("r2")!.style.width).toBe(`${3 * 40}px`);
    releasePointer(trackOf("r2"), 780);

    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(updateCalls()).toEqual([
      expect.objectContaining({
        rowId: "r2",
        cells: { due: { start: "2026-11-28", end: "2026-11-30" } },
      }),
    ]);
  });

  it("creates a row with the clicked date from the new-row line and opens it", async () => {
    const created = row("r9", { due: { start: "2026-11-28" } });
    vi.mocked(createRow).mockResolvedValue(created);
    renderTimeline();
    fireEvent.pointerMove(trackOf("new"), pointer(700));
    expect(placeholderIn("new")!.style.left).toBe(`${TODAY_LEFT}px`);

    press(trackOf("new"), 700);
    releasePointer(trackOf("new"), 700);

    await waitFor(() => expect(openRow).toHaveBeenCalledWith("r9"));
    expect(vi.mocked(createRow).mock.calls[0][0]).toMatchObject({
      pageId: "base-1",
      cells: { due: { start: "2026-11-28" } },
    });
    expect(queryClient.getQueryData(["base-row", "base-1", "r9"])).toBe(created);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Created record for /));
  });

  it("lets viewers open bars but not drag, resize or place dates", () => {
    renderTimeline({ editable: false });
    expect(handlesOf("r1")).toEqual([]);
    expect(fireEvent.mouseDown(bar("r1")!, { button: 0 })).toBe(true);
    dragPointer(bar("r1")!, 500, 620);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);
    fireEvent.pointerMove(trackOf("r2"), pointer(700));
    dragPointer(trackOf("r2"), 700, 780);
    expect(placeholderIn("r2")).toBeNull();
    expect(updateRow).not.toHaveBeenCalled();

    fireEvent.click(bar("r1")!);
    expect(openRow).toHaveBeenCalledWith("r1");
  });

  it("keeps bars from a read-only date source click-to-open for editors", () => {
    const created = { ...row("r1", { title: "Launch" }), createdAt: "2026-11-20T10:00:00.000Z" };
    renderTimeline({ view: timelineView({ datePropertyId: "created" }), rows: [created] });
    expect(handlesOf("r1")).toEqual([]);
    const before = leftOf("r1");
    dragPointer(bar("r1")!, 500, 620);
    expect(leftOf("r1")).toBe(before);
    fireEvent.pointerMove(trackOf("new"), pointer(700));
    dragPointer(trackOf("new"), 700, 700);
    expect(placeholderIn("new")).toBeNull();
    expect(updateRow).not.toHaveBeenCalled();
    expect(createRow).not.toHaveBeenCalled();

    fireEvent.click(bar("r1")!);
    expect(openRow).toHaveBeenCalledWith("r1");
  });

  it("shows the hovered bar's dates on the axis and follows a drag", () => {
    renderTimeline();
    expect(axisRange()).toBeNull();
    fireEvent.pointerEnter(bar("r1")!, pointer(500));
    expect(axisRange()!.style.left).toBe(`${LAUNCH_LEFT}px`);
    expect(within(axisRange()!).getByText("Nov 20")).toBeTruthy();
    expect(within(axisRange()!).getByText("Nov 24")).toBeTruthy();
    fireEvent.pointerLeave(bar("r1")!, pointer(500));
    expect(axisRange()).toBeNull();

    press(bar("r1")!, 500);
    movePointer(bar("r1")!, 620);
    expect(within(axisRange()!).getByText("Nov 23")).toBeTruthy();
    expect(within(axisRange()!).getByText("Nov 27")).toBeTruthy();
  });

  it("lets outside listeners see a press on a bar while blocking its drag and text selection", () => {
    renderTimeline();
    const outside = vi.fn();
    document.addEventListener("mousedown", outside);
    try {
      expect(press(bar("r1")!, 500)).toBe(true);
      expect(fireEvent.mouseDown(bar("r1")!, { button: 0, buttons: 1 })).toBe(false);
      expect(outside).toHaveBeenCalledTimes(1);
      releasePointer(bar("r1")!, 500);
      fireEvent.click(bar("r1")!);
      expect(openRow).toHaveBeenCalledWith("r1");
    } finally {
      document.removeEventListener("mousedown", outside);
    }
  });

  it("clears the placeholder and the axis range once an undated row gets its dates", async () => {
    renderCachedTimeline();
    fireEvent.pointerMove(trackOf("r2"), pointer(700));
    expect(within(axisRange()!).getByText("Nov 28")).toBeTruthy();
    press(trackOf("r2"), 700);
    releasePointer(trackOf("r2"), 700);

    await waitFor(() => expect(bar("r2")).not.toBeNull());
    expect(axisRange()).toBeNull();
    expect(placeholderIn("r2")).toBeNull();
  });

  it("drops the axis range when the hovered row goes away", () => {
    const { rerender } = renderTimeline();
    fireEvent.pointerEnter(bar("r1")!, pointer(500));
    expect(axisRange()).not.toBeNull();

    rerender({ rows: [someday] });
    expect(axisRange()).toBeNull();
  });

  it("leaves resize handles off bars too narrow to grab", () => {
    const short = row("r3", { title: "Review", due: { start: "2026-11-26" } });
    renderTimeline({ view: timelineView({ zoom: "quarter" }), rows: [launch, short] });
    expect(handlesOf("r1")).toEqual(["start", "end"]);
    expect(handlesOf("r3")).toEqual([]);
  });

  it("draws resize grips only on bars at least 48px wide", () => {
    const short = row("r3", { title: "Review", due: { start: "2026-11-26", end: "2026-11-28" } });
    renderTimeline({ view: timelineView({ zoom: "quarter" }), rows: [launch, short] });
    const grips = (rowId: string) =>
      Array.from(bar(rowId)!.querySelectorAll("[data-timeline-handle]")).map((el) =>
        el.hasAttribute("data-grip"),
      );

    expect(bar("r1")!.style.width).toBe("60px");
    expect(grips("r1")).toEqual([true, true]);
    expect(bar("r3")!.style.width).toBe("36px");
    expect(grips("r3")).toEqual([false, false]);
  });
});

describe("BaseTimeline table panel", () => {
  const resizer = () => document.querySelector<HTMLElement>("[data-timeline-resize]")!;
  const tableWidth = () => canvasVar("--timeline-table-width");

  it("resizes the table by its edge and saves the width once for editors", () => {
    renderTimeline();
    press(resizer(), 400);
    movePointer(resizer(), 450);
    movePointer(resizer(), 470.6);
    expect(tableWidth()).toBe("470.6px");
    expect(document.body.style.cursor).toBe("col-resize");
    expect(updateTimelineConfig).not.toHaveBeenCalled();

    releasePointer(resizer(), 470.6);
    expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
    expect(updateTimelineConfig).toHaveBeenCalledWith({ tableWidth: 471 });
    expect(tableWidth()).toBe("471px");
    expect(document.body.style.cursor).toBe("");
  });

  it("keeps the table between its minimum and 60% of the timeline", () => {
    renderTimeline();
    press(resizer(), 400);
    movePointer(resizer(), 1400);
    expect(tableWidth()).toBe("600px");
    movePointer(resizer(), -400);
    expect(tableWidth()).toBe("180px");

    movePointer(resizer(), 1400);
    releasePointer(resizer(), 1400);
    expect(updateTimelineConfig).toHaveBeenCalledWith({ tableWidth: 600 });
  });

  it("keeps a viewer's table width local", () => {
    renderTimeline({ editable: false });
    dragPointer(resizer(), 400, 470);
    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(tableWidth()).toBe("470px");
    cleanup();

    renderTimeline({ editable: false });
    expect(tableWidth()).toBe("470px");
  });

  it("saves nothing for a press without a drag or a cancelled drag", () => {
    renderTimeline();
    dragPointer(resizer(), 400, 400);
    press(resizer(), 400);
    movePointer(resizer(), 470);
    fireEvent.pointerCancel(resizer(), pointer(470));

    expect(tableWidth()).toBe("400px");
    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(document.body.style.cursor).toBe("");
  });

  it("cancels the resize when the pointer moves with no button pressed", () => {
    renderTimeline();
    press(resizer(), 400);
    movePointer(resizer(), 470);
    movePointer(resizer(), 480, { buttons: 0 });
    expect(tableWidth()).toBe("400px");
    expect(document.body.style.cursor).toBe("");

    releasePointer(resizer(), 480);
    expect(updateTimelineConfig).not.toHaveBeenCalled();
  });

  it("saves nothing for a drag back to the start", () => {
    renderTimeline();
    press(resizer(), 400);
    movePointer(resizer(), 470);
    movePointer(resizer(), 400.2);
    releasePointer(resizer(), 400.2);
    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(tableWidth()).toBe("400px");
  });

  it("keeps a wider saved width when a drag pushes against the limit", () => {
    renderTimeline({ view: timelineView({ tableWidth: 900 }) });
    expect(tableWidth()).toBe("600px");
    dragPointer(resizer(), 600, 700);
    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(tableWidth()).toBe("600px");
  });

  it("names the resize edge for assistive technology", () => {
    renderTimeline();
    const edge = screen.getByRole("separator", { name: "Resize table" });
    expect(edge).toBe(resizer());
    expect(edge.getAttribute("aria-orientation")).toBe("vertical");
    expect(edge.getAttribute("aria-valuenow")).toBe("400");
    expect(edge.getAttribute("aria-valuemin")).toBe("180");
    expect(edge.getAttribute("aria-valuemax")).toBe("600");
    expect(edge.tabIndex).toBe(0);
  });

  it("resizes the table with the arrow keys and saves once the presses settle", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      renderTimeline();
      const edge = resizer();
      fireEvent.keyDown(edge, { key: "ArrowRight" });
      fireEvent.keyDown(edge, { key: "ArrowRight" });
      fireEvent.keyDown(edge, { key: "ArrowLeft" });
      fireEvent.keyDown(edge, { key: "ArrowRight" });
      expect(tableWidth()).toBe("432px");
      expect(edge.getAttribute("aria-valuenow")).toBe("432");

      act(() => vi.advanceTimersByTime(499));
      expect(updateTimelineConfig).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
      expect(updateTimelineConfig).toHaveBeenCalledWith({ tableWidth: 432 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a viewer's keyboard resize within the bounds and local", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      renderTimeline({ editable: false });
      for (let step = 0; step < 20; step += 1) fireEvent.keyDown(resizer(), { key: "ArrowLeft" });
      expect(tableWidth()).toBe("180px");
      act(() => vi.advanceTimersByTime(500));
      expect(updateTimelineConfig).not.toHaveBeenCalled();
      cleanup();

      renderTimeline({ editable: false });
      expect(tableWidth()).toBe("180px");
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves a pending keyboard resize once when the edge is pressed before it settles", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      renderTimeline();
      fireEvent.keyDown(resizer(), { key: "ArrowRight" });
      dragPointer(resizer(), 416, 416);
      expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
      expect(updateTimelineConfig).toHaveBeenCalledWith({ tableWidth: 416 });
      expect(tableWidth()).toBe("416px");

      act(() => vi.advanceTimersByTime(500));
      expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves a pending keyboard resize when the table is hidden before it settles", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { rerender } = renderTimeline();
      fireEvent.keyDown(resizer(), { key: "ArrowRight" });
      rerender({ view: timelineView({ showTable: false }) });
      expect(updateTimelineConfig).toHaveBeenCalledWith({ tableWidth: 416 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts the cursor back when the timeline goes away mid-resize", () => {
    renderTimeline();
    press(resizer(), 400);
    movePointer(resizer(), 470);
    cleanup();
    expect(document.body.style.cursor).toBe("");
  });

  it("offers no resize edge while the table is hidden", () => {
    renderTimeline({ view: timelineView({ showTable: false }) });
    expect(document.querySelector("[data-timeline-resize]")).toBeNull();
  });

  it("lets editors choose the table's columns", () => {
    renderTimeline();
    fireEvent.click(screen.getByRole("button", { name: "Table properties" }));
    expect(screen.getByText("Table properties")).toBeTruthy();

    fireEvent.click(screen.getByText("Owner"));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ tablePropertyIds: ["status", "owner"] });
  });

  it("keeps the column chooser from viewers", () => {
    renderTimeline({ editable: false });
    expect(screen.queryByRole("button", { name: "Table properties" })).toBeNull();
  });
});

describe("BaseTimeline dependencies", () => {
  const blockedBy = {
    id: "blockedBy",
    pageId: "base-1",
    name: "Blocked by",
    type: "relation",
    position: "a6",
    typeOptions: {
      relationId: "rel-1",
      targetBaseId: "base-1",
      direction: "source",
      inversePropertyId: null,
      allowMultiple: true,
    },
    isPrimary: false,
  };
  const withDependencies = { ...base, properties: [...base.properties, blockedBy] } as unknown as IBase;
  const review = {
    ...row("r3", { title: "Review", due: { start: "2026-11-26" } }),
    relations: { blockedBy: { count: 1, rows: [{ id: "r1", title: "Launch" }] } },
  } as IBaseRow;
  const dependencyLayer = () => document.querySelector("[data-timeline-dependencies]");
  const hitLayer = () => document.querySelector("[data-timeline-dependency-hits]");
  const follows = (earlier: Node, later: Node) =>
    (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const renderWith = (dependencyPropertyId?: string) =>
    renderTimeline({
      base: withDependencies,
      view: timelineView(dependencyPropertyId ? { dependencyPropertyId } : {}),
      rows: [launch, review],
    });

  it("draws dependency arrows only when the view waits on a relation", () => {
    renderWith();
    expect(dependencyLayer()).toBeNull();
    expect(hitLayer()).toBeNull();
    cleanup();

    renderWith("status");
    expect(dependencyLayer()).toBeNull();
    expect(hitLayer()).toBeNull();
    cleanup();

    renderWith("blockedBy");
    expect(dependencyLayer()).not.toBeNull();
    expect(document.querySelector('[data-timeline-arrow="r1:r3"]')).not.toBeNull();
  });

  it("draws arrows under the rows and lays their hit areas over the rows", () => {
    renderWith("blockedBy");
    const rowLines = document.querySelectorAll("[data-timeline-row]");

    expect(follows(dependencyLayer()!, rowLines[0])).toBe(true);
    expect(follows(rowLines[rowLines.length - 1], hitLayer()!)).toBe(true);
    expect(hitLayer()!.querySelector('[data-dependency-arrow="r1:r3"]')).not.toBeNull();
    expect(dependencyLayer()!.querySelector("[data-dependency-arrow]")).toBeNull();
  });

  it("keeps the arrows still while scrolling horizontally", () => {
    renderWith("blockedBy");
    const start = scroller().scrollLeft;
    expect(dependencyLayouts.count).toBeGreaterThan(0);
    dependencyLayouts.count = 0;

    scrollHorizontally(start + 40);
    scrollHorizontally(start - 40);
    expect(dependencyLayouts.count).toBe(0);

    scrollHorizontally(100);
    expect(dependencyLayouts.count).toBeGreaterThan(0);
  });

  const canEditLinks = (target: IBaseRow, canEdit: boolean) =>
    ({
      ...target,
      relations: { blockedBy: { count: 0, rows: [], ...target.relations?.blockedBy, permissions: { canEdit } } },
    }) as IBaseRow;
  const linkDots = (rowId: string) =>
    Array.from(bar(rowId)!.querySelectorAll("[data-timeline-link]"), (dot) =>
      dot.getAttribute("data-timeline-link"),
    );
  const renderLinkable = (props: Partial<BaseTimelineProps> = {}, canEdit = true) =>
    renderTimeline({
      base: withDependencies,
      view: timelineView({ dependencyPropertyId: "blockedBy" }),
      rows: [canEditLinks(launch, canEdit), canEditLinks(review, canEdit)],
      ...props,
    });

  it("puts link dots on both ends of each bar only for editors who can edit the dependency", () => {
    renderLinkable();
    expect(linkDots("r1")).toEqual(["start", "end"]);
    expect(linkDots("r3")).toEqual(["start", "end"]);
    expect(bar("r1")!.querySelector("[data-timeline-link]")!.getAttribute("aria-hidden")).toBe("true");
    cleanup();

    renderLinkable({ editable: false });
    expect(document.querySelector("[data-timeline-link]")).toBeNull();
    cleanup();

    renderLinkable({}, false);
    expect(document.querySelector("[data-timeline-link]")).toBeNull();
    cleanup();

    renderLinkable({ view: timelineView(), editable: false });
    expect(document.querySelector("[data-timeline-link]")).toBeNull();
  });

  it("opens setup when an editor starts dragging an unconfigured connector", () => {
    renderTimeline();
    const dot = bar("r1")!.querySelector('[data-timeline-link="end"]')!;
    expect(linkDots("r1")).toEqual(["start", "end"]);
    fireEvent.pointerEnter(bar("r1")!, pointer(500));
    expect(screen.queryByRole("switch", { name: "Dependencies" })).toBeNull();
    press(dot, 600);
    movePointer(dot, 608);
    const toggle = screen.getByRole("switch", { name: "Dependencies" });
    releasePointer(bar("r1")!, 608);
    fireEvent.click(bar("r1")!);
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(screen.queryByRole("switch", { name: "Dependencies" })).toBeNull();
    expect(createProperty).not.toHaveBeenCalled();
    expect(updateTimelineConfig).not.toHaveBeenCalled();
    expect(updateRelationLinks).not.toHaveBeenCalled();
    expect(updateRow).not.toHaveBeenCalled();
    expect(openRow).not.toHaveBeenCalled();
  });

  it("ignores a connector click released back on the task", () => {
    renderTimeline();
    const dot = bar("r1")!.querySelector('[data-timeline-link="end"]')!;
    press(dot, 500);
    releasePointer(bar("r1")!, 501);
    expect(screen.queryByRole("dialog", { name: "Dependencies" })).toBeNull();
  });

  it("dismisses setup when its task leaves the timeline", () => {
    const { rerender } = renderTimeline();
    const dot = bar("r1")!.querySelector('[data-timeline-link="end"]')!;
    press(dot, 500);
    releasePointer(dot, 500);
    expect(screen.getByRole("dialog", { name: "Dependencies" })).toBeTruthy();
    rerender({ rows: [someday] });
    rerender({ rows: [launch, someday] });
    expect(screen.queryByRole("dialog", { name: "Dependencies" })).toBeNull();
  });

  it("finishes enabling dependencies if the editor dismisses setup while the property pair is being created", async () => {
    let finishCreate!: (property: IBaseProperty) => void;
    vi.mocked(createProperty).mockReturnValue(new Promise((resolve) => { finishCreate = resolve; }));
    renderTimeline();
    const dot = bar("r1")!.querySelector('[data-timeline-link="start"]')!;
    press(dot, 500);
    releasePointer(dot, 500);
    fireEvent.click(dot);
    const toggle = screen.getByRole("switch", { name: "Dependencies" });
    expect(createProperty).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    await waitFor(() => expect(createProperty).toHaveBeenCalledWith(expect.objectContaining({
      pageId: "base-1", name: "Blocked by", type: "relation",
      typeOptions: { targetBaseId: "base-1", twoWay: true, inverseName: "Blocking", allowMultiple: true },
    })));
    // WebKit can leave focus on the page after the switch is clicked.
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Dependencies" })).toBeNull();
    await act(async () => finishCreate(blockedBy as IBaseProperty));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ dependencyPropertyId: "blockedBy" });
    expect(updateRelationLinks).not.toHaveBeenCalled();
  });

  it("makes the bar a dot is dragged onto wait on the dot's bar, moving no task", async () => {
    const kickoff = canEditLinks(row("r3", { title: "Kickoff", due: { start: "2026-11-26" } }), true);
    renderLinkable({ rows: [canEditLinks(launch, true), kickoff] });
    const endDot = bar("r1")!.querySelector('[data-timeline-link="end"]')!;
    press(endDot, 700);
    movePointer(bar("r3")!, 800);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`);
    expect(document.querySelector("[data-dependency-link]")).not.toBeNull();
    releasePointer(bar("r3")!, 800);

    await waitFor(() => expect(updateRelationLinks).toHaveBeenCalledTimes(1));
    expect(updateRelationLinks).toHaveBeenCalledWith({
      pageId: "base-1",
      rowId: "r3",
      propertyId: "blockedBy",
      add: ["r1"],
      requestId: expect.any(String),
    });
    expect(document.querySelector("[data-dependency-link]")).toBeNull();
    expect(updateRow).not.toHaveBeenCalled();
    expect(openRow).not.toHaveBeenCalled();
  });

  it("removes a dependency from its selected arrow", async () => {
    renderLinkable();
    fireEvent.click(document.querySelector('[data-dependency-arrow="r1:r3"]')!);
    fireEvent.click(screen.getByRole("button", { name: "Remove dependency" }));

    await waitFor(() => expect(updateRelationLinks).toHaveBeenCalledTimes(1));
    expect(updateRelationLinks).toHaveBeenCalledWith({
      pageId: "base-1",
      rowId: "r3",
      propertyId: "blockedBy",
      remove: ["r1"],
      requestId: expect.any(String),
    });
    expect(updateRow).not.toHaveBeenCalled();
  });

  it("reveals an offscreen arrowhead on click and keeps the timeline still on hover", () => {
    renderLinkable();
    const arrow = document.querySelector('[data-dependency-arrow="r1:r3"]')!;
    const start = parseFloat(bar("r3")!.style.left);
    scrollHorizontally(start + 200);
    fireEvent.pointerEnter(arrow, pointer(500));
    expect(scroller().scrollLeft).toBe(start + 200);
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
    fireEvent.click(arrow);
    expect(scroller().scrollLeft).toBeLessThanOrEqual(start - 24);
    expect(scroller().scrollLeft + TRACK_VIEWPORT).toBeGreaterThan(start);
    expect(screen.getByRole("button", { name: "Remove dependency" })).toBeTruthy();
  });

  it("shows edge dates on the resize handles and keeps removal behind a click", () => {
    renderLinkable();
    const arrow = document.querySelector('[data-dependency-arrow="r1:r3"]')!;
    const start = bar("r1")!.querySelector('[data-timeline-handle="start"]')!;
    const end = bar("r1")!.querySelector('[data-timeline-handle="end"]')!;
    fireEvent.pointerEnter(arrow, pointer(480));
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
    expect(start.hasAttribute("data-date")).toBe(false);
    fireEvent.pointerEnter(start, pointer(500));
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
    expect(start.getAttribute("data-date")).toBe("Nov 20");
    expect(end.getAttribute("data-date")).toBe("Nov 24");
    fireEvent.click(arrow);
    fireEvent.mouseDown(start);
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
    expect(updateRelationLinks).not.toHaveBeenCalled();
  });
});

describe("BaseTimeline rescheduling", () => {
  const blockedBy = {
    id: "blockedBy",
    pageId: "base-1",
    name: "Blocked by",
    type: "relation",
    position: "a6",
    typeOptions: {
      relationId: "rel-1",
      targetBaseId: "base-1",
      direction: "source",
      inversePropertyId: null,
      allowMultiple: true,
    },
    isPrimary: false,
  };
  const withDependencies = { ...base, properties: [...base.properties, blockedBy] } as unknown as IBase;
  const reply = (over: Record<string, unknown> = {}) => ({
    rows: [
      {
        rowId: "r1",
        cells: { due: { start: "2026-11-23", end: "2026-11-27" } },
        before: { due: { start: "2026-11-20", end: "2026-11-24" } },
        after: { due: { start: "2026-11-23", end: "2026-11-27" } },
      },
      {
        rowId: "r3",
        cells: { due: { start: "2026-11-28", end: "2026-11-29" } },
        before: { due: { start: "2026-11-26", end: "2026-11-27" } },
        after: { due: { start: "2026-11-28", end: "2026-11-29" } },
      },
    ],
    moved: 1,
    loop: false,
    updatedAt: "2026-11-29T00:00:00Z",
    ...over,
  });
  const renderWith = (timeline: Record<string, unknown>) =>
    renderTimeline({ base: withDependencies, view: timelineView(timeline) });
  const lastNotice = () => notifications.show.mock.calls.at(-1)?.[0];

  it("reschedules when the view waits on a relation and updates no row", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 0 }));
    renderWith({ dependencyPropertyId: "blockedBy", dependencyShift: "keepGap" });
    dragPointer(bar("r1")!, 500, 620);

    await waitFor(() => expect(rescheduleRow).toHaveBeenCalledTimes(1));
    expect(vi.mocked(rescheduleRow).mock.calls[0][0]).toEqual(
      expect.objectContaining({
        pageId: "base-1",
        viewId: "v1",
        rowId: "r1",
        timeZone: "UTC",
        cells: { due: { start: "2026-11-23", end: "2026-11-27" } },
      }),
    );
    expect(updateRow).not.toHaveBeenCalled();
    await waitFor(() => expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Moved Launch to /)));
  });

  it("treats a missing shift as overlap and reschedules", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 0 }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(rescheduleRow).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["shift none", { dependencyPropertyId: "blockedBy", dependencyShift: "none" }],
    ["no dependency property", {}],
  ])("updates only the dragged row with %s", async (_name, timeline) => {
    renderWith(timeline);
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(updateRow).toHaveBeenCalledTimes(1));
    expect(rescheduleRow).not.toHaveBeenCalled();
  });

  it("offers Undo with the count when other tasks moved", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 2 }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    expect(lastNotice()).toEqual(expect.objectContaining({ id: "timeline-undo-v1", autoClose: 10000 }));
  });

  it("shows no notice when nothing else moved", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 0 }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(announce).toHaveBeenCalled());
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it("sends the reply's rows when Undo is clicked", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 1 }));
    vi.mocked(undoReschedule).mockResolvedValue({ rows: [], restored: 2, skipped: 0, updatedAt: "" });
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    render(<MantineProvider env="test">{lastNotice().message}</MantineProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(undoReschedule).toHaveBeenCalledTimes(1));
    expect(vi.mocked(undoReschedule).mock.calls[0][0]).toEqual(
      expect.objectContaining({
        pageId: "base-1",
        viewId: "v1",
        rows: reply().rows.map(({ rowId, before, after }) => ({ rowId, before, after })),
      }),
    );
    await waitFor(() =>
      expect(notifications.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: "timeline-undo-v1", message: "Restored 2 tasks" }),
      ),
    );
  });

  it("closes the earlier notice when the next bar is dragged", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 1 }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    notifications.hide.mockClear();
    dragPointer(bar("r1")!, 500, 620);
    expect(notifications.hide).toHaveBeenCalledWith("timeline-undo-v1");
  });

  const editableLinks = (r: IBaseRow, blockers: { id: string; title: string }[] = []) =>
    ({
      ...r,
      relations: { blockedBy: { count: blockers.length, rows: blockers, permissions: { canEdit: true } } },
    }) as unknown as IBaseRow;
  const seedNotice = async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 1 }));
    renderTimeline({
      base: withDependencies,
      view: timelineView({ dependencyPropertyId: "blockedBy" }),
      rows: [
        editableLinks(launch),
        editableLinks(row("r3", { title: "Review", due: { start: "2026-11-26" } }), [
          { id: "r1", title: "Launch" },
        ]),
        editableLinks(row("r4", { title: "Kickoff", due: { start: "2026-11-27" } })),
      ],
    });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    notifications.hide.mockClear();
  };

  it("closes the notice on a link edit", async () => {
    await seedNotice();
    press(bar("r1")!.querySelector('[data-timeline-link="end"]')!, 700);
    movePointer(bar("r4")!, 800);
    releasePointer(bar("r4")!, 800);
    await waitFor(() => expect(updateRelationLinks).toHaveBeenCalledTimes(1));
    expect(notifications.hide).toHaveBeenCalledWith("timeline-undo-v1");
  });

  it("closes the notice when a dependency is removed", async () => {
    await seedNotice();
    fireEvent.click(document.querySelector('[data-dependency-arrow="r1:r3"]')!);
    fireEvent.click(screen.getByRole("button", { name: "Remove dependency" }));
    await waitFor(() => expect(updateRelationLinks).toHaveBeenCalledTimes(1));
    expect(notifications.hide).toHaveBeenCalledWith("timeline-undo-v1");
  });

  it("explains a loop and keeps the dragged row's announcement", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 0, loop: true }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    expect(lastNotice().message).toBe("These tasks wait on each other in a loop, so only Launch moved.");
    expect(announce).toHaveBeenCalled();
  });

  it("keeps one loop notice per view and replaces it on the next loop", async () => {
    vi.mocked(rescheduleRow).mockResolvedValue(reply({ moved: 0, loop: true }));
    renderWith({ dependencyPropertyId: "blockedBy" });
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
    dragPointer(bar("r1")!, 500, 620);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(2));

    expect(notifications.show.mock.calls.map(([notice]) => notice.id)).toEqual([
      "timeline-loop-v1",
      "timeline-loop-v1",
    ]);
    const hidden = notifications.hide.mock.calls.findIndex(([id]) => id === "timeline-loop-v1");
    expect(hidden).toBeGreaterThan(-1);
    expect(notifications.hide.mock.invocationCallOrder[hidden]).toBeLessThan(
      notifications.show.mock.invocationCallOrder[1],
    );
  });

  it("puts the bar and the axis back when the reschedule fails", async () => {
    vi.mocked(rescheduleRow).mockRejectedValue(
      Object.assign(new Error("Request failed with status code 403"), {
        isAxiosError: true,
        response: { status: 403, data: { message: "Forbidden" } },
      }),
    );
    renderCachedTimeline({ base: withDependencies, view: timelineView({ dependencyPropertyId: "blockedBy" }) });
    dragPointer(bar("r1")!, 500, 620);
    expect(leftOf("r1")).toBe(`${LAUNCH_LEFT + 120}px`);
    expect(within(axisRange()!).getByText("Nov 23")).toBeTruthy();

    await waitFor(() => expect(leftOf("r1")).toBe(`${LAUNCH_LEFT}px`));
    expect(within(axisRange()!).getByText("Nov 20")).toBeTruthy();
    expect(within(axisRange()!).getByText("Nov 24")).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledTimes(1);
    expect(lastNotice().color).toBe("red");
  });
});
