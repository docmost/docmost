import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseProperty, IBaseView } from "@/ee/base/types/base.types";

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
vi.mock("@/features/page/queries/page-query", () => ({
  usePageQuery: () => ({ data: undefined }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("@/ee/base/services/base-service", () => ({
  createView: vi.fn(),
  updateView: vi.fn(),
  deleteView: vi.fn(),
  createProperty: vi.fn(),
  updateProperty: vi.fn(),
  deleteProperty: vi.fn(),
  reorderProperty: vi.fn(),
}));

import { queryClient } from "@/main.tsx";
import { createProperty, createView } from "@/ee/base/services/base-service";
import { ViewCreateMenu } from "./view-create-menu";

const property = (id: string, name: string, type: string, isPrimary = false) =>
  ({ id, pageId: "base-1", name, type, position: id, typeOptions: {}, isPrimary }) as unknown as IBaseProperty;

const title = property("title", "Title", "text", true);
const due = property("due", "Due", "date");
const finish = property("finish", "Finish", "date");
const created = property("created", "Created", "createdAt");

const baseWith = (properties: IBaseProperty[]) =>
  ({ id: "base-1", spaceId: "space-1", name: "Plan", properties, views: [] }) as unknown as IBase;

function openMenu(base: IBase) {
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <ViewCreateMenu base={base} pageId="base-1" onViewChange={vi.fn()} />
      </MantineProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add view" }));
}

const timelineItem = () => screen.getByRole("menuitem", { name: /^Timeline/ });
const menuItems = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

beforeEach(() => {
  editable.current = true;
  features.current = ["bases", "bases:timeline"];
  queryClient.clear();
  vi.mocked(createView).mockReset();
  vi.mocked(createView).mockImplementation(async (input) => ({ id: "v-new", ...input }) as unknown as IBaseView);
  vi.mocked(createProperty).mockReset();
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
});

describe("ViewCreateMenu", () => {
  it("lists Timeline after Calendar", () => {
    openMenu(baseWith([title, due]));
    expect(menuItems()).toEqual(["Table", "Kanban", "Calendar", "Timeline"]);
  });

  it("creates a timeline by the only date property", async () => {
    openMenu(baseWith([title, due]));
    fireEvent.click(timelineItem());

    await waitFor(() =>
      expect(createView).toHaveBeenCalledWith({
        pageId: "base-1",
        name: "Timeline",
        type: "timeline",
        config: { timeline: { datePropertyId: "due" } },
      }),
    );
  });

  it("asks which date to draw the timeline by when there are several", async () => {
    openMenu(baseWith([title, due, finish, created]));
    fireEvent.click(timelineItem());

    expect(menuItems()).toEqual(["Timeline by", "Due", "Finish", "Created", "Create date property"]);
    expect(createView).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("menuitem", { name: "Finish" }));
    await waitFor(() =>
      expect(createView).toHaveBeenCalledWith({
        pageId: "base-1",
        name: "Timeline",
        type: "timeline",
        config: { timeline: { datePropertyId: "finish" } },
      }),
    );
  });

  it("creates a date property for a new timeline", async () => {
    vi.mocked(createProperty).mockResolvedValue(property("new", "Date", "date"));
    openMenu(baseWith([title]));
    fireEvent.click(timelineItem());
    fireEvent.click(screen.getByRole("menuitem", { name: "Create date property" }));

    await waitFor(() =>
      expect(createView).toHaveBeenCalledWith({
        pageId: "base-1",
        name: "Timeline",
        type: "timeline",
        config: { timeline: { datePropertyId: "new" } },
      }),
    );
    expect(createProperty).toHaveBeenCalledWith({ pageId: "base-1", name: "Date", type: "date" });
  });

  it("leaves Create date property out for viewers", () => {
    editable.current = false;
    openMenu(baseWith([title, due, finish]));
    fireEvent.click(timelineItem());
    expect(menuItems()).toEqual(["Timeline by", "Due", "Finish"]);
  });

  it("keeps the calendar's date step", async () => {
    openMenu(baseWith([title, due, finish]));
    fireEvent.click(screen.getByRole("menuitem", { name: "Calendar" }));
    expect(menuItems()).toEqual(["Calendar by", "Due", "Finish", "Create date property"]);

    fireEvent.click(screen.getByRole("menuitem", { name: "Due" }));
    await waitFor(() =>
      expect(createView).toHaveBeenCalledWith({
        pageId: "base-1",
        name: "Calendar",
        type: "calendar",
        config: { calendar: { datePropertyId: "due" } },
      }),
    );
  });

  it("locks Timeline behind an upgrade and keeps the menu open when it is clicked", () => {
    features.current = ["bases"];
    openMenu(baseWith([title, due]));

    const item = timelineItem();
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(within(item).getByText("Upgrade")).toBeTruthy();

    fireEvent.click(item);
    expect(createView).not.toHaveBeenCalled();
    expect(menuItems()).toEqual(["Table", "Kanban", "Calendar", "TimelineUpgrade"]);
  });
});
