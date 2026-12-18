import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseView } from "@/ee/base/types/base.types";
import type { KanbanCardProperties } from "@/ee/base/components/kanban/kanban-card-properties";

type ChooserProps = Parameters<typeof KanbanCardProperties>[0];

const updateTimelineConfig = vi.hoisted(() => vi.fn());
const chooser = vi.hoisted(() => ({ props: undefined as unknown }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en-US" } }),
}));
vi.mock("@/ee/base/queries/base-view-query", () => ({
  useUpdateTimelineConfig: () => updateTimelineConfig,
}));
vi.mock("@/ee/base/components/kanban/kanban-card-properties", () => ({
  KanbanCardProperties: (props: unknown) => {
    chooser.props = props;
    return null;
  },
}));

import { TimelineTableProperties } from "./timeline-table-properties";

const base = { id: "base-1", properties: [], views: [] } as unknown as IBase;
const view = {
  id: "v1",
  pageId: "base-1",
  name: "Timeline",
  type: "timeline",
  config: { timeline: { datePropertyId: "due", tablePropertyIds: ["status", "owner"] } },
} as unknown as IBaseView;

function renderChooser() {
  render(
    <TimelineTableProperties base={base} view={view} pageId="base-1">
      <button type="button">Open</button>
    </TimelineTableProperties>,
  );
  return chooser.props as ChooserProps;
}

beforeEach(() => updateTimelineConfig.mockReset());
afterEach(cleanup);

describe("TimelineTableProperties", () => {
  it("lists the table's columns in their order", () => {
    const props = renderChooser();
    expect(props.title).toBe("Table properties");
    expect(props.visibleIds).toEqual(["status", "owner"]);
    expect(props.order).toEqual(["status", "owner"]);
  });

  it("saves the columns in their new order", () => {
    const props = renderChooser();
    props.onChangeOrder!(["due", "owner", "status"]);
    expect(updateTimelineConfig).toHaveBeenCalledWith({ tablePropertyIds: ["owner", "status"] });

    props.onChangeVisible!(["status", "owner", "due"]);
    expect(updateTimelineConfig).toHaveBeenLastCalledWith({ tablePropertyIds: ["status", "owner", "due"] });
  });

  it("saves nothing when the columns stay the same", () => {
    const props = renderChooser();
    props.onChangeOrder!(["status", "due", "owner"]);
    expect(updateTimelineConfig).not.toHaveBeenCalled();
  });
});
