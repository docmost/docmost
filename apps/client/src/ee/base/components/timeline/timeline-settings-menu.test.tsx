import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseProperty, IBaseView } from "@/ee/base/types/base.types";

const updateTimelineConfig = vi.hoisted(() => vi.fn());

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
vi.mock("@/ee/base/queries/base-view-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ee/base/queries/base-view-query")>()),
  useUpdateTimelineConfig: () => updateTimelineConfig,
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
import { createProperty } from "@/ee/base/services/base-service";
import { TimelineSettingsMenu } from "./timeline-settings-menu";

const property = (id: string, name: string, type: string, isPrimary = false) =>
  ({ id, pageId: "base-1", name, type, position: id, typeOptions: {}, isPrimary }) as unknown as IBaseProperty;

const title = property("title", "Title", "text", true);
const due = property("due", "Due", "date");
const created = property("created", "Created", "createdAt");
const finish = property("finish", "Finish", "date");
const owner = property("owner", "Owner", "text");
const review = property("review", "Review", "date");
const everyProperty = [title, due, created, finish, owner, review];
const selfRelation = (id: string, name: string) =>
  ({
    ...property(id, name, "relation"),
    typeOptions: { targetBaseId: "base-1" },
  }) as unknown as IBaseProperty;
const otherRelation = {
  ...property("elsewhere", "Elsewhere", "relation"),
  typeOptions: { targetBaseId: "base-2" },
} as unknown as IBaseProperty;

function openSettings(timeline: Record<string, unknown> = {}, properties = everyProperty) {
  const base = { id: "base-1", properties, views: [] } as unknown as IBase;
  const view = {
    id: "v1",
    pageId: "base-1",
    name: "Timeline",
    type: "timeline",
    config: { timeline: { datePropertyId: "due", ...timeline } },
  } as unknown as IBaseView;
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <TimelineSettingsMenu base={base} view={view} pageId="base-1" />
      </MantineProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Timeline settings" }));
}

function choose(select: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: select }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

const toggle = (name: string) => screen.getByRole("switch", { name }) as HTMLInputElement;
const options = () => screen.getAllByRole("option").map((option) => option.textContent);

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  queryClient.clear();
  updateTimelineConfig.mockReset();
  vi.mocked(createProperty).mockReset();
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
  vi.unstubAllGlobals();
});

describe("TimelineSettingsMenu", () => {
  it("draws the timeline by another date", () => {
    openSettings();
    fireEvent.click(screen.getByRole("combobox", { name: "Timeline by" }));
    expect(options()).toEqual(["Due", "Created", "Finish", "Review"]);

    fireEvent.click(screen.getByRole("option", { name: "Created" }));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ datePropertyId: "created" });
  });

  it("drops the end date when it becomes the start", () => {
    openSettings({ endPropertyId: "finish" });
    choose("Timeline by", "Finish");
    expect(updateTimelineConfig).toHaveBeenCalledWith({ datePropertyId: "finish", endPropertyId: null });
  });

  it("turns on a separate end date with the first other date property", () => {
    openSettings();
    expect(toggle("Separate end date").checked).toBe(false);
    expect(screen.queryByRole("combobox", { name: "End date" })).toBeNull();

    fireEvent.click(toggle("Separate end date"));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ endPropertyId: "finish" });
  });

  it("turns the separate end date off", () => {
    openSettings({ endPropertyId: "finish" });
    expect(toggle("Separate end date").checked).toBe(true);

    fireEvent.click(toggle("Separate end date"));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ endPropertyId: null });
  });

  it("offers only the other date properties as the end date", () => {
    openSettings({ endPropertyId: "finish" });
    fireEvent.click(screen.getByRole("combobox", { name: "End date" }));
    expect(options()).toEqual(["Finish", "Review"]);

    fireEvent.click(screen.getByRole("option", { name: "Review" }));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ endPropertyId: "review" });
  });

  it("offers to create an end date property when there is no other date property", async () => {
    vi.mocked(createProperty).mockResolvedValue(property("new", "Date", "date"));
    openSettings({}, [title, due, created, owner]);
    const separateEnd = screen.getByRole("switch", {
      name: "Separate end date Needs another date property",
    }) as HTMLInputElement;
    expect(separateEnd.disabled).toBe(true);
    expect(separateEnd.checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Create end date property" }));
    await waitFor(() => expect(updateTimelineConfig).toHaveBeenCalledWith({ endPropertyId: "new" }));
    expect(createProperty).toHaveBeenCalledWith({ pageId: "base-1", name: "Date", type: "date" });
  });

  it("keeps the end date controls disabled until there is a start date", () => {
    openSettings({ datePropertyId: "gone", endPropertyId: "finish" });
    expect(toggle("Separate end date").checked).toBe(true);
    expect(toggle("Separate end date").disabled).toBe(true);
    expect((screen.getByRole("combobox", { name: "End date" }) as HTMLInputElement).disabled).toBe(true);
    cleanup();

    openSettings({ datePropertyId: undefined }, [title, owner]);
    const createEnd = screen.getByRole("button", { name: "Create end date property" }) as HTMLButtonElement;
    expect(createEnd.disabled).toBe(true);
  });

  it("offers no end date property to create while another date property exists", () => {
    openSettings();
    expect(screen.queryByRole("button", { name: "Create end date property" })).toBeNull();
  });

  it("shows and hides the table", () => {
    openSettings();
    expect(toggle("Show table").checked).toBe(true);
    fireEvent.click(toggle("Show table"));
    expect(updateTimelineConfig).toHaveBeenCalledWith({ showTable: false });
  });

  it("draws the timeline by a new date property and keeps the end date", async () => {
    vi.mocked(createProperty).mockResolvedValue(property("new", "Date", "date"));
    openSettings({ endPropertyId: "finish" });
    fireEvent.click(screen.getByRole("button", { name: "Create date property" }));

    await waitFor(() => expect(updateTimelineConfig).toHaveBeenCalledWith({ datePropertyId: "new" }));
    expect(updateTimelineConfig).toHaveBeenCalledTimes(1);
    expect(createProperty).toHaveBeenCalledWith({ pageId: "base-1", name: "Date", type: "date" });
  });

  describe("dependencies", () => {
    it("creates a Blocked by relation when there is none and saves it", async () => {
      vi.mocked(createProperty).mockResolvedValue(selfRelation("blocked", "Blocked by"));
      openSettings({}, [...everyProperty, otherRelation]);
      expect(toggle("Dependencies").checked).toBe(false);
      expect(screen.queryByRole("combobox", { name: "Waiting on" })).toBeNull();

      fireEvent.click(toggle("Dependencies"));
      await waitFor(() =>
        expect(updateTimelineConfig).toHaveBeenCalledWith({ dependencyPropertyId: "blocked" }),
      );
      expect(createProperty).toHaveBeenCalledWith({
        pageId: "base-1",
        name: "Blocked by",
        type: "relation",
        typeOptions: {
          targetBaseId: "base-1",
          twoWay: true,
          inverseName: "Blocking",
          allowMultiple: true,
        },
      });
    });

    it("uses an existing self-relation without creating one", () => {
      openSettings({}, [...everyProperty, otherRelation, selfRelation("deps", "Deps")]);
      fireEvent.click(toggle("Dependencies"));
      expect(updateTimelineConfig).toHaveBeenCalledWith({ dependencyPropertyId: "deps" });
      expect(createProperty).not.toHaveBeenCalled();
    });

    it("lists only self-relations in Waiting on and saves the choice", () => {
      openSettings({ dependencyPropertyId: "deps" }, [
        ...everyProperty,
        otherRelation,
        selfRelation("deps", "Deps"),
        selfRelation("more", "More"),
      ]);
      expect(toggle("Dependencies").checked).toBe(true);
      fireEvent.click(screen.getByRole("combobox", { name: "Waiting on" }));
      expect(options()).toEqual(["Deps", "More"]);
      fireEvent.click(screen.getByRole("option", { name: "More" }));
      expect(updateTimelineConfig).toHaveBeenCalledWith({ dependencyPropertyId: "more" });
    });

    it("saves how waiting tasks move", () => {
      openSettings({ dependencyPropertyId: "deps" }, [...everyProperty, selfRelation("deps", "Deps")]);
      fireEvent.click(screen.getByRole("combobox", { name: "When a task moves" }));
      expect(options()).toEqual([
        "Move waiting tasks only if they'd overlap",
        "Move waiting tasks by the same amount",
        "Don't move waiting tasks",
      ]);
      fireEvent.click(screen.getByRole("option", { name: "Move waiting tasks by the same amount" }));
      expect(updateTimelineConfig).toHaveBeenCalledWith({ dependencyShift: "keepGap" });
    });

    it("clears both keys when turned off", () => {
      openSettings({ dependencyPropertyId: "deps", dependencyShift: "keepGap" }, [
        ...everyProperty,
        selfRelation("deps", "Deps"),
      ]);
      fireEvent.click(toggle("Dependencies"));
      expect(updateTimelineConfig).toHaveBeenCalledWith({
        dependencyPropertyId: null,
        dependencyShift: null,
      });
    });

    it("disables the move setting for a created-time timeline", () => {
      openSettings({ datePropertyId: "created", dependencyPropertyId: "deps" }, [
        ...everyProperty,
        selfRelation("deps", "Deps"),
      ]);
      expect(
        (screen.getByRole("combobox", { name: "When a task moves" }) as HTMLInputElement).disabled,
      ).toBe(true);
    });
  });
});
