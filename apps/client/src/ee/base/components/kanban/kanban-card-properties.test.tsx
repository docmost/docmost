import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBase, IBaseProperty, IBaseView } from "@/ee/base/types/base.types";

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
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("@/ee/base/services/base-service", () => ({
  createView: vi.fn(),
  updateView: vi.fn(),
  deleteView: vi.fn(),
}));

import { queryClient } from "@/main.tsx";
import { updateView } from "@/ee/base/services/base-service";
import { KanbanCardProperties } from "./kanban-card-properties";

const property = (id: string, name: string, type: string, isPrimary = false) =>
  ({ id, pageId: "base-1", name, type, position: id, typeOptions: {}, isPrimary }) as unknown as IBaseProperty;

const view = {
  id: "v1",
  pageId: "base-1",
  name: "Kanban",
  type: "kanban",
  config: { visiblePropertyIds: ["status"] },
} as unknown as IBaseView;
const base = {
  id: "base-1",
  properties: [property("title", "Title", "text", true), property("status", "Status", "select"), property("owner", "Owner", "text")],
  views: [view],
} as unknown as IBase;

function renderProperties(props: Partial<Parameters<typeof KanbanCardProperties>[0]> = {}) {
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">
        <KanbanCardProperties opened onClose={vi.fn()} base={base} view={view} pageId="base-1" {...props}>
          <button type="button">Open</button>
        </KanbanCardProperties>
      </MantineProvider>
    </QueryClientProvider>,
  );
}

const rowOrder = () => screen.getAllByText(/^(Title|Status|Owner)$/).map((name) => name.textContent);

beforeEach(() => {
  queryClient.clear();
  queryClient.setQueryData(["bases", "base-1"], base);
  vi.mocked(updateView).mockReset();
  vi.mocked(updateView).mockImplementation(async (input) => ({ ...view, ...input }) as unknown as IBaseView);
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

describe("KanbanCardProperties", () => {
  it("saves the card properties on the view", async () => {
    renderProperties();
    expect(screen.getByText("Card properties")).toBeTruthy();

    fireEvent.click(screen.getByText("Owner"));
    await waitFor(() =>
      expect(updateView).toHaveBeenCalledWith({
        viewId: "v1",
        pageId: "base-1",
        config: { visiblePropertyIds: ["status", "owner"] },
      }),
    );
  });

  it("hands the list to a caller that keeps it elsewhere", () => {
    const onChangeVisible = vi.fn();
    renderProperties({
      title: "Table properties",
      visibleIds: ["owner"],
      order: ["owner"],
      onChangeVisible,
      onChangeOrder: vi.fn(),
    });
    expect(screen.getByText("Table properties")).toBeTruthy();
    expect(rowOrder()).toEqual(["Title", "Owner", "Status"]);

    fireEvent.click(screen.getByText("Status"));
    expect(onChangeVisible).toHaveBeenCalledWith(["owner", "status"]);
    expect(updateView).not.toHaveBeenCalled();
  });
});
