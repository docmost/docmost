import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
const viewer = vi.hoisted(() => ({
  current: { timeZone: "UTC", weekStart: 1, today: "2026-11-28" },
}));
const openRow = vi.hoisted(() => vi.fn());
const updateTimelineConfig = vi.hoisted(() => vi.fn());
const cardFieldRenders = vi.hoisted(() => ({ count: 0 }));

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
}));

import { getDefaultStore } from "jotai";
import { queryClient } from "@/main.tsx";
import { createRow } from "@/ee/base/services/base-service";
import { timelineLocalSettingsAtomFamily } from "@/ee/base/atoms/base-atoms";
import { ymdToDay } from "@/ee/base/services/timeline-scale";
import { BaseTimeline, type BaseTimelineProps } from "./base-timeline";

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

const layoutProps = ["clientWidth", "clientHeight", "offsetWidth", "offsetHeight"] as const;
const layoutSizes: Record<(typeof layoutProps)[number], number> = {
  clientWidth: SCROLLER_WIDTH,
  offsetWidth: SCROLLER_WIDTH,
  clientHeight: SCROLLER_HEIGHT,
  offsetHeight: SCROLLER_HEIGHT,
};

function setScrollerWidth(width: number) {
  layoutSizes.clientWidth = width;
  layoutSizes.offsetWidth = width;
}
const originalLayout = new Map<string, PropertyDescriptor | undefined>();

function stubScrollerLayout() {
  for (const prop of layoutProps) {
    originalLayout.set(prop, Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop));
    Object.defineProperty(HTMLElement.prototype, prop, {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-timeline-scroller") ? layoutSizes[prop] : 0;
      },
    });
  }
}

function restoreScrollerLayout() {
  for (const [prop, descriptor] of originalLayout) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, prop, descriptor);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop];
  }
  originalLayout.clear();
}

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

function renderTimeline(props: Partial<BaseTimelineProps> = {}) {
  const onFetchNextPage = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <MemoryRouter>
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
          />
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>,
  );
  return { onFetchNextPage };
}

const scroller = () => document.querySelector<HTMLElement>("[data-timeline-scroller]")!;
const canvasVar = (name: string) =>
  document.querySelector<HTMLElement>("[data-timeline-axis]")!.parentElement!.style.getPropertyValue(name);
const bar = (rowId: string) => document.querySelector<HTMLElement>(`[data-timeline-bar="${rowId}"]`);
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
  vi.mocked(createRow).mockReset();
  scrollTo.mockClear();
  cardFieldRenders.count = 0;
  getDefaultStore().set(timelineLocalSettingsAtomFamily("v1"), {});
  setScrollerWidth(SCROLLER_WIDTH);
  frames = [];
  viewer.current = { timeZone: "UTC", weekStart: 1, today: "2026-11-28" };
  stubScrollerLayout();
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: scrollTo });
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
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

  it("draws a bar no wider than the rendered window and marks the ends it cuts", () => {
    const decade = row("r4", { title: "Decade", due: { start: "2020-01-01", end: "2030-12-31" } });
    const longAgo = row("r5", { title: "Long ago", due: { start: "2020-01-01" } });
    renderTimeline({ view: timelineView({ zoom: "hours" }), rows: [decade, longAgo] });

    const decadeBar = bar("r4")!;
    expect(decadeBar.style.left).toBe("0px");
    expect(decadeBar.style.width).toBe(`${2 * 14 * 6912}px`);
    expect(decadeBar.hasAttribute("data-clipped-start")).toBe(true);
    expect(decadeBar.hasAttribute("data-clipped-end")).toBe(true);
    expect(decadeBar.getAttribute("aria-label")).toContain("2020");
    expect(bar("r5")).toBeNull();
    expect(screen.getByRole("button", { name: "Scroll to Long ago" })).toBeTruthy();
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

  it("shows the empty state when the date property is gone", () => {
    renderTimeline({ view: timelineView({ datePropertyId: "gone" }) });
    expect(screen.getByText("This timeline's date property is no longer available.")).toBeTruthy();
    expect(document.querySelector("[data-timeline-scroller]")).toBeNull();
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
