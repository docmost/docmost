import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBaseProperty, IBaseRow, RelationPreview } from "@/ee/base/types/base.types";
import type { TimelineRange } from "@/ee/base/services/timeline-adapter";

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
import { TimelineDependencyLayer } from "./timeline-dependency-layer";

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

let client: QueryClient;

function renderLayer(
  rows: IBaseRow[],
  preview: { rowId: string; range: TimelineRange } | null = null,
) {
  render(
    <QueryClientProvider client={client}>
      <TimelineDependencyLayer
        rows={rows}
        firstIndex={0}
        lastIndex={rows.length - 1}
        source={{ start: due }}
        timeZone="UTC"
        dayToX={dayToX}
        trackWidth={4000}
        height={600}
        property={blockedBy}
        pageId="base-1"
        preview={preview}
        editable
      />
    </QueryClientProvider>,
  );
}

const arrowLine = (key: string) =>
  document.querySelector<SVGPathElement>(`[data-timeline-arrow="${key}"] > path:last-child`);
const stubTitle = (key: string) =>
  document.querySelector(`[data-timeline-stub="${key}"] > title`)?.textContent;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listRelationRows).mockReset();
});
afterEach(() => {
  cleanup();
});

describe("TimelineDependencyLayer", () => {
  it("draws an arrow between two bars and a stub for a task that isn't loaded", () => {
    renderLayer([design, build]);

    const layer = document.querySelector("[data-timeline-dependencies]")!;
    expect(layer.tagName.toLowerCase()).toBe("svg");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(arrowLine("r1:r2")!.getAttribute("d")).toBe(
      arrowPath({ x: 4 * 40, y: centre(0) }, { x: 5 * 40, y: centre(1) }),
    );
    expect(stubTitle("gone:r2")).toBe("Waiting on Research");
  });

  it("follows the dragged bar's preview", () => {
    renderLayer([design, build], {
      rowId: "r1",
      range: { startDay: ymdToDay("2026-10-31"), endDay: ymdToDay("2026-11-03") },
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
    renderLayer([design, crowded, review]);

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
