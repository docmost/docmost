import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBaseProperty, IBaseRow, RelationPreview } from "@/ee/base/types/base.types";
import type { TimelineDateSource, TimelineRange } from "@/ee/base/services/timeline-adapter";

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
vi.mock("@/ee/base/services/base-relation-service", () => ({ listRelationRows: vi.fn() }));

import { listRelationRows } from "@/ee/base/services/base-relation-service";
import { ymdToDay } from "@/ee/base/services/timeline-scale";
import { arrowPath } from "@/ee/base/services/timeline-dependencies";
import { useTimelineDependencies } from "./use-timeline-dependencies";
import { TimelineDependencyHitLayer, TimelineDependencyLayer } from "./timeline-dependency-layer";
import { isTimelinePress } from "./timeline-press";
import type { TimelineLinkPreview } from "./use-timeline-link-drag";
import { restorePointerCapture, stubPointerEvents } from "./pointer-test-utils";

const ORIGIN = ymdToDay("2026-11-01");
const dayToX = (day: number) => (day - ORIGIN) * 40;
const centre = (index: number) => index * 37 + 37 / 2;

const due = {
  id: "due",
  pageId: "base-1",
  name: "Due",
  type: "date",
  position: "a1",
  typeOptions: {},
  isPrimary: false,
} as unknown as IBaseProperty;
const source: TimelineDateSource = { start: due };
const blockedBy = {
  id: "blockedBy",
  pageId: "base-1",
  name: "Blocked by",
  type: "relation",
  position: "a2",
  typeOptions: {
    relationId: "rel-1",
    targetBaseId: "base-1",
    direction: "source",
    inversePropertyId: "blocking",
    allowMultiple: true,
  },
  isPrimary: false,
} as unknown as IBaseProperty;

const waitingOn = (rows: [id: string, title: string][], count = rows.length): RelationPreview => ({
  count,
  rows: rows.map(([id, title]) => ({ id, title })),
});
const row = (id: string, start: string, end: string, relations: Record<string, RelationPreview> = {}) =>
  ({ id, pageId: "base-1", cells: { due: { start, end } }, relations, position: id }) as unknown as IBaseRow;

const design = row("r1", "2026-11-02", "2026-11-04");
const build = row("r2", "2026-11-06", "2026-11-09", {
  blockedBy: waitingOn([
    ["r1", "Design"],
    ["gone", "Research"],
  ]),
});
const review = row("r3", "2026-10-26", "2026-10-28");
const ship = row("r4", "2026-11-12", "2026-11-14", { blockedBy: waitingOn([["r1", "Design"]]) });
const onRemove = vi.fn();

type LayersProps = {
  rows: IBaseRow[];
  preview: { rowId: string; range: TimelineRange } | null;
  editable: boolean;
  linkPreview: TimelineLinkPreview | null;
};

function Layers({ rows, preview, editable, linkPreview }: LayersProps) {
  const dependencies = useTimelineDependencies({
    rows,
    firstIndex: 0,
    lastIndex: rows.length - 1,
    source,
    timeZone: "UTC",
    dayToX,
    property: blockedBy,
    pageId: "base-1",
    preview,
  });
  return (
    <>
      <TimelineDependencyLayer dependencies={dependencies!} trackWidth={4000} height={600} />
      <TimelineDependencyHitLayer
        dependencies={dependencies!}
        trackWidth={4000}
        height={600}
        editable={editable}
        linkPreview={linkPreview}
        onRemove={onRemove}
      />
    </>
  );
}

let client: QueryClient;

function renderLayers(
  rows: IBaseRow[],
  { preview = null, editable = true, linkPreview = null }: Partial<LayersProps> = {},
) {
  render(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">
        <Layers rows={rows} preview={preview} editable={editable} linkPreview={linkPreview} />
      </MantineProvider>
    </QueryClientProvider>,
  );
}

const lines = () => document.querySelector<SVGSVGElement>("[data-timeline-dependencies]")!;
const hits = () => document.querySelector<SVGSVGElement>("[data-timeline-dependency-hits]")!;
const arrowLine = (key: string) => lines().querySelector(`[data-timeline-arrow="${key}"]`);
const arrowHit = (key: string) => hits().querySelector(`[data-dependency-arrow="${key}"]`)!;
const highlighted = () =>
  Array.from(hits().querySelectorAll("[data-dependency-highlight]"), (path) =>
    path.getAttribute("data-dependency-highlight"),
  );
const outlinedBars = () =>
  Array.from(hits().querySelectorAll("[data-dependency-bar]"), (rect) => rect.getAttribute("data-dependency-bar"));

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listRelationRows).mockReset();
  onRemove.mockReset();
  stubPointerEvents();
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
  vi.unstubAllGlobals();
  restorePointerCapture();
});

describe("TimelineDependencyLayer", () => {
  it("draws an arrow between two bars and a stub for a task that isn't loaded, with no hit areas", () => {
    renderLayers([design, build]);

    expect(lines().tagName.toLowerCase()).toBe("svg");
    expect(lines().getAttribute("aria-hidden")).toBe("true");
    expect(arrowLine("r1:r2")!.getAttribute("d")).toBe(
      arrowPath({ x: 4 * 40, y: centre(0) }, { x: 5 * 40, y: centre(1) }),
    );
    expect(lines().querySelector('[data-timeline-stub="gone:r2"]')).not.toBeNull();
    expect(lines().querySelectorAll("[data-dependency-arrow], [data-dependency-stub], title")).toHaveLength(0);
  });

  it("follows the dragged bar's preview", () => {
    renderLayers([design, build], {
      preview: { rowId: "r1", range: { startDay: ymdToDay("2026-10-31"), endDay: ymdToDay("2026-11-03") } },
    });

    expect(arrowLine("r1:r2")!.getAttribute("d")).toBe(
      arrowPath({ x: 2 * 40, y: centre(0) }, { x: 5 * 40, y: centre(1) }),
    );
  });

  it("loads the full list of a row with more links than its preview holds", async () => {
    const crowded = row("r2", "2026-11-06", "2026-11-09", {
      blockedBy: waitingOn([["r1", "Design"]], 11),
    });
    vi.mocked(listRelationRows).mockResolvedValue({
      items: [
        { id: "r1", title: "Design" },
        { id: "r3", title: "Review" },
      ],
      meta: {} as never,
    });
    renderLayers([design, crowded, review]);

    await waitFor(() => expect(arrowLine("r3:r2")).not.toBeNull());
    expect(arrowLine("r1:r2")).not.toBeNull();
    expect(listRelationRows).toHaveBeenCalledTimes(1);
    expect(listRelationRows).toHaveBeenCalledWith({
      pageId: "base-1",
      rowId: "r2",
      propertyId: "blockedBy",
      limit: 100,
    });
    expect(
      client.getQueryData(["base-relations", "list", "base-1", "r2", "blockedBy", "", "timeline"]),
    ).toBeDefined();
  });
});

describe("TimelineDependencyHitLayer", () => {
  it("lays a hit path over each arrow and puts the stub tooltip on a hit area", () => {
    renderLayers([design, build]);

    expect(hits().getAttribute("aria-hidden")).toBe("true");
    expect(hits().querySelector('[data-dependency-arrow="r1:r2"]')!.getAttribute("d")).toBe(
      arrowLine("r1:r2")!.getAttribute("d"),
    );
    const stub = hits().querySelector('[data-dependency-stub="gone:r2"]')!;
    expect(stub.tagName.toLowerCase()).toBe("rect");
    expect(stub.querySelector("title")!.textContent).toBe("Waiting on Research");
    expect(hits().querySelectorAll("[data-timeline-arrow], [data-timeline-stub]")).toHaveLength(0);
  });

  it("clips arrow hit paths away from the bars they cross and keeps the parts between bars", () => {
    const offsite = row("r4", "2026-10-30", "2026-11-10");
    const launch = row("r5", "2026-11-08", "2026-11-09", { blockedBy: waitingOn([["r1", "Design"]]) });
    renderLayers([design, offsite, launch]);

    const hit = hits().querySelector('[data-dependency-arrow="r1:r5"]')!;
    expect(hit.getAttribute("d")).toBe(arrowLine("r1:r5")!.getAttribute("d"));
    const clipId = hit.parentElement!.getAttribute("clip-path")!.match(/^url\(#(.+)\)$/)![1];
    const clip = document.getElementById(clipId)!.querySelector("[data-dependency-clip]")!;
    expect(clip.getAttribute("clip-rule")).toBe("evenodd");

    const bars = Array.from(
      clip.getAttribute("d")!.matchAll(/M(-?[\d.]+) (-?[\d.]+)h(-?[\d.]+)v(-?[\d.]+)h/g),
      ([, x, y, width, height]) => ({ x: +x, y: +y, width: +width, height: +height }),
    );
    expect(bars).toContainEqual({ x: -80, y: 37 + 4.5, width: 480, height: 28 });
    const onBar = ({ x, y }: { x: number; y: number }) =>
      bars.some((bar) => x >= bar.x && x <= bar.x + bar.width && y >= bar.y && y <= bar.y + bar.height);
    expect(onBar({ x: 168, y: centre(1) })).toBe(true);
    expect(onBar({ x: 164, y: centre(0) })).toBe(false);
    expect(onBar({ x: 168, y: 37 })).toBe(false);
    expect(onBar({ x: 230, y: centre(2) })).toBe(false);
  });

  it("gives viewers the stub tooltips but no arrow hit paths", () => {
    renderLayers([design, build], { editable: false });

    expect(hits().querySelector("[data-dependency-arrow]")).toBeNull();
    expect(hits().querySelector('[data-dependency-stub="gone:r2"] > title')!.textContent).toBe(
      "Waiting on Research",
    );
  });

  it("shows removal at the waiting bar only after the line is clicked", () => {
    renderLayers([design, build, ship]);
    const arrow = arrowHit("r1:r4");
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    Object.defineProperty(mouseDown, "target", { value: arrow });
    expect(isTimelinePress(mouseDown)).toBe(true);

    fireEvent.pointerEnter(arrow, { clientX: 300, clientY: 120 });
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
    fireEvent.click(arrow, { clientX: 300, clientY: 120 });
    const button = screen.getByRole("button", { name: "Remove dependency" });
    expect(button.style.left).toBe("calc(var(--timeline-table-width) + 440px)");
    expect(button.style.top).toBe(`${centre(2)}px`);
    expect(document.activeElement).toBe(button);
    fireEvent.pointerOut(arrow, { relatedTarget: button });
    expect(screen.getByRole("button", { name: "Remove dependency" })).toBe(button);
    expect(highlighted()).toEqual(["r1:r4"]);
    // WebKit blurs the button on mouse-down, including the mouse-down synthesized by a tap.
    if (fireEvent.mouseDown(button)) fireEvent.blur(button);
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.mouseUp(button);
    fireEvent.click(button);

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledWith({ blockerId: "r1", waitingId: "r4" });
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
  });

  it("waits for a tap on touchscreens", () => {
    renderLayers([design, build]);
    const arrow = arrowHit("r1:r2");
    const remove = () => screen.queryByRole("button", { name: "Remove dependency" });
    fireEvent.pointerEnter(arrow, { pointerType: "touch" });
    expect(remove()).toBeNull();
    fireEvent.click(arrow);
    expect(remove()).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("keeps the chosen blocker when two arrows converge on the same waiting bar", () => {
    const shared = row("r4", "2026-11-12", "2026-11-14", {
      blockedBy: waitingOn([["r1", "Design"], ["r2", "Build"]]),
    });
    renderLayers([design, build, shared]);
    const first = arrowHit("r1:r4");
    fireEvent.pointerEnter(first);
    expect(first.parentElement!.lastElementChild).toBe(first);
    fireEvent.click(first);
    fireEvent.pointerLeave(first);
    fireEvent.pointerEnter(arrowHit("r2:r4"));
    expect(highlighted()).toEqual(["r1:r4"]);
    const remove = screen.getByRole("button", { name: "Remove dependency" });
    fireEvent.click(remove);
    expect(onRemove.mock.calls).toEqual([[{ blockerId: "r1", waitingId: "r4" }]]);
  });

  it("finishes raising a hovered line before a mouse press can start", () => {
    renderLayers([design, build, ship]);
    const first = arrowHit("r1:r2");
    expect(first.parentElement!.lastElementChild).not.toBe(first);

    act(() => {
      first.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
      // A WebKit press loses its click if React moves the target between down and up.
      expect(first.parentElement!.lastElementChild).toBe(first);
    });
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
  });

  it("dismisses the removal button on Escape, focus loss, or a press elsewhere", () => {
    renderLayers([design, build]);
    const removeButton = () => screen.queryByRole("button", { name: "Remove dependency" });

    fireEvent.click(arrowHit("r1:r2"));
    expect(document.activeElement).toBe(removeButton());
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(removeButton()).toBeNull();

    fireEvent.click(arrowHit("r1:r2"));
    fireEvent.blur(removeButton()!, { relatedTarget: document.createElement("input") });
    expect(removeButton()).toBeNull();

    fireEvent.click(arrowHit("r1:r2"));
    expect(removeButton()).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(removeButton()).toBeNull();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("highlights the hovered arrow and its two bars, not the arrows sharing its line", () => {
    renderLayers([design, build, ship]);
    fireEvent.pointerEnter(arrowHit("r1:r4"));
    expect(highlighted()).toEqual(["r1:r4"]);
    expect(hits().querySelector("[data-dependency-highlight]")!.getAttribute("d")).toBe(
      arrowLine("r1:r4")!.getAttribute("d"),
    );
    expect(outlinedBars()).toEqual(["r1", "r4"]);

    fireEvent.pointerLeave(arrowHit("r1:r4"));
    expect(highlighted()).toEqual([]);
    expect(outlinedBars()).toEqual([]);

    fireEvent.pointerEnter(arrowHit("r1:r2"), { buttons: 1 });
    expect(highlighted()).toEqual([]);
  });

  it("draws a dashed line from the dragged dot to the pointer and outlines the bar under it", () => {
    renderLayers([design, build], {
      linkPreview: { fromRowId: "r1", side: "end", x: 300, y: 60, targetRowId: "r2" },
    });
    const link = hits().querySelector("[data-dependency-link]")!;
    expect(link.querySelector("path")!.getAttribute("d")).toBe(`M${4 * 40 + 13} ${centre(0)}L300 60`);
    expect(link.querySelector("circle")!.getAttribute("cx")).toBe(`${4 * 40 + 13}`);
    expect(outlinedBars()).toEqual(["r2"]);
    const outline = hits().querySelector('[data-dependency-bar="r2"]')!;
    expect([outline.getAttribute("x"), outline.getAttribute("y"), outline.getAttribute("width")]).toEqual([
      "200",
      `${37 + 4.5}`,
      "160",
    ]);
    cleanup();

    renderLayers([design, build], {
      linkPreview: { fromRowId: "r2", side: "start", x: 20, y: 10, targetRowId: null },
    });
    expect(hits().querySelector("[data-dependency-link] path")!.getAttribute("d")).toBe(
      `M${5 * 40 - 13} ${centre(1)}L20 10`,
    );
    expect(outlinedBars()).toEqual([]);
  });
});
