import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("@/ee/base/services/base-service", () => ({
  listRows: vi.fn(),
  createRow: vi.fn(),
  updateRow: vi.fn(),
  deleteRow: vi.fn(),
  deleteRows: vi.fn(),
  getRowInfo: vi.fn(),
  reorderRow: vi.fn(),
  rescheduleRow: vi.fn(),
  undoReschedule: vi.fn(),
}));
vi.mock("@/ee/base/queries/rows-refresh", () => ({
  scheduleRowsRefresh: vi.fn(),
  cancelRowsRefresh: vi.fn(),
}));
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => ({ timeZone: "UTC", weekStart: 0, today: "2026-11-12" }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { queryClient } from "@/main.tsx";
import { notifications } from "@mantine/notifications";
import { getRowInfo, rescheduleRow, undoReschedule } from "@/ee/base/services/base-service";
import {
  useRescheduleRowMutation,
  useUndoRescheduleMutation,
} from "./base-row-query";

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);
const LIST = ["base-rows", "p1", undefined, undefined, undefined];
const row = (id: string, cells: Record<string, unknown>) => ({
  id,
  pageId: "p1",
  cells,
  position: id,
  updatedAt: "2026-11-12T10:00:00.000Z",
  lastUpdatedById: "u1",
});
const cached = (id: string) =>
  (queryClient.getQueryData(LIST) as { pages: { items: ReturnType<typeof row>[] }[] }).pages[0].items.find(
    (r) => r.id === id,
  )!;
const input = {
  pageId: "p1",
  viewId: "v1",
  rowId: "r1",
  cells: { due: "2026-11-20" },
  timeZone: "UTC",
};

beforeEach(() => {
  queryClient.clear();
  vi.mocked(rescheduleRow).mockReset();
  vi.mocked(undoReschedule).mockReset();
  vi.mocked(notifications.show).mockClear();
  queryClient.setQueryData(LIST, {
    pages: [{ items: [row("r1", { due: "2026-11-01" }), row("r2", { due: "2026-11-05" })], meta: {} }],
    pageParams: [undefined],
  });
});
afterEach(cleanup);

describe("useRescheduleRowMutation", () => {
  it("patches the dragged row before the reply and the moved rows from it", async () => {
    let reply!: (value: unknown) => void;
    vi.mocked(rescheduleRow).mockReturnValue(new Promise((resolve) => (reply = resolve)) as never);
    const { result } = renderHook(() => useRescheduleRowMutation(), { wrapper });

    let done!: Promise<unknown>;
    act(() => {
      done = result.current.mutateAsync(input);
    });
    await waitFor(() => expect(cached("r1").cells.due).toBe("2026-11-20"));
    expect(cached("r2").cells.due).toBe("2026-11-05");
    expect(rescheduleRow).toHaveBeenCalledWith(
      expect.objectContaining({ ...input, requestId: expect.any(String) }),
    );

    reply({
      rows: [
        { rowId: "r1", cells: { due: "2026-11-20" }, before: {}, after: {} },
        { rowId: "r2", cells: { due: "2026-11-24" }, before: {}, after: {} },
      ],
      moved: 1,
      loop: false,
      updatedAt: "2026-11-12T11:00:00.000Z",
    });
    await act(() => done);

    expect(cached("r2").cells.due).toBe("2026-11-24");
    expect(cached("r2").updatedAt).toBe("2026-11-12T11:00:00.000Z");
  });

  it("rolls the dragged row back and tells the user when the call fails", async () => {
    vi.mocked(rescheduleRow).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useRescheduleRowMutation(), { wrapper });

    await act(() => result.current.mutateAsync(input).catch(() => undefined));

    expect(cached("r1").cells.due).toBe("2026-11-01");
    expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ color: "red" }));
  });
});

describe("useUndoRescheduleMutation", () => {
  it("patches the restored rows", async () => {
    vi.mocked(undoReschedule).mockResolvedValue({
      rows: [{ rowId: "r2", cells: { due: "2026-11-02" } }],
      restored: 1,
      skipped: 0,
      updatedAt: "2026-11-12T12:00:00.000Z",
    });
    const { result } = renderHook(() => useUndoRescheduleMutation(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        pageId: "p1",
        viewId: "v1",
        rows: [{ rowId: "r2", before: { due: "2026-11-02" }, after: { due: "2026-11-24" } }],
      }),
    );

    expect(cached("r2").cells.due).toBe("2026-11-02");
    expect(cached("r2").updatedAt).toBe("2026-11-12T12:00:00.000Z");
  });

  it("leaves a row with a pending update alone and reconciles it when its chain settles", async () => {
    let reply!: (value: unknown) => void;
    vi.mocked(rescheduleRow).mockReturnValue(new Promise((resolve) => (reply = resolve)) as never);
    vi.mocked(getRowInfo).mockResolvedValue(row("r2", { due: "2026-11-30" }) as never);
    vi.mocked(undoReschedule).mockResolvedValue({
      rows: [
        { rowId: "r1", cells: { due: "2026-11-02" } },
        { rowId: "r2", cells: { due: "2026-11-03" } },
      ],
      restored: 2,
      skipped: 0,
      updatedAt: "2026-11-12T12:00:00.000Z",
    });
    const reschedule = renderHook(() => useRescheduleRowMutation(), { wrapper });
    const undo = renderHook(() => useUndoRescheduleMutation(), { wrapper });

    let pending!: Promise<unknown>;
    act(() => {
      pending = reschedule.result.current.mutateAsync({ ...input, rowId: "r2", cells: { due: "2026-11-30" } });
    });
    await waitFor(() => expect(cached("r2").cells.due).toBe("2026-11-30"));

    await act(() =>
      undo.result.current.mutateAsync({
        pageId: "p1",
        viewId: "v1",
        rows: [
          { rowId: "r1", before: { due: "2026-11-02" }, after: {} },
          { rowId: "r2", before: { due: "2026-11-03" }, after: {} },
        ],
      }),
    );
    expect(cached("r1").cells.due).toBe("2026-11-02");
    expect(cached("r2").cells.due).toBe("2026-11-30");

    reply({
      rows: [{ rowId: "r2", cells: { due: "2026-11-30" }, before: {}, after: {} }],
      moved: 0,
      loop: false,
      updatedAt: "2026-11-12T13:00:00.000Z",
    });
    await act(() => pending);
    await waitFor(() => expect(getRowInfo).toHaveBeenCalledWith("r2", "p1"));
  });
});
