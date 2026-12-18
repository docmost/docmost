import { EventEmitter } from "node:events";
import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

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
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => ({ timeZone: "UTC", weekStart: 0, today: "2026-11-12" }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { queryClient } from "@/main.tsx";
import { notifications } from "@mantine/notifications";
import { getRowInfo, reorderRow, rescheduleRow, undoReschedule, updateRow } from "@/ee/base/services/base-service";
import { retainBaseSubscription } from "@/ee/base/hooks/use-base-socket";
import type { IBaseRow, RescheduleRowResult } from "@/ee/base/types/base.types";
import {
  useReorderRowMutation,
  useRescheduleRowMutation,
  useUndoRescheduleMutation,
  useUpdateRowMutation,
} from "./base-row-query";

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);
const LIST = ["base-rows", "p1", undefined, undefined, undefined];
const DETAIL = ["base-row", "p1", "r2"];
const row = (id: string, cells: Record<string, unknown>): IBaseRow => ({
  id,
  pageId: "p1",
  workspaceId: "w1",
  creatorId: "u1",
  createdAt: "2026-11-12T10:00:00.000Z",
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
const move: RescheduleRowResult = {
  rows: [
    { rowId: "r1", cells: input.cells, before: {}, after: {} },
    { rowId: "r2", cells: { due: "2026-11-24" }, before: {}, after: {} },
  ],
  moved: 1,
  loop: false,
  updatedAt: "2026-11-12T11:00:00.000Z",
};
const later = "2026-11-12T12:00:00.000Z";
const waitingRows = () => [cached("r2"), queryClient.getQueryData<IBaseRow>(DETAIL)];

function observeRowCaches(readList: () => Promise<unknown>, readRow: () => Promise<unknown>) {
  for (const [queryKey, queryFn] of [[LIST, readList], [DETAIL, readRow]] as const) {
    const observer = new QueryObserver(queryClient, { queryKey, queryFn, staleTime: Infinity });
    onTestFinished(observer.subscribe(() => {}));
  }
}

function subscribeToRowEvents() {
  const socket = new EventEmitter();
  onTestFinished(retainBaseSubscription(socket as unknown as Socket, "p1", queryClient));
  return (event: object) => socket.emit("message", { ...event, pageId: "p1" });
}

async function delayMoveResponse() {
  let reply!: (result: RescheduleRowResult) => void;
  vi.mocked(rescheduleRow).mockReturnValue(new Promise((resolve) => (reply = resolve)));
  const { result } = renderHook(() => useRescheduleRowMutation(), { wrapper });
  let done!: Promise<RescheduleRowResult>;
  act(() => {
    done = result.current.mutateAsync(input);
  });
  await waitFor(() => expect(rescheduleRow).toHaveBeenCalledTimes(1));
  return async () => {
    reply(move);
    await act(() => done);
  };
}

beforeEach(() => {
  queryClient.clear();
  vi.mocked(rescheduleRow).mockReset();
  vi.mocked(undoReschedule).mockReset();
  vi.mocked(reorderRow).mockReset();
  vi.mocked(updateRow).mockReset();
  vi.mocked(getRowInfo).mockReset();
  vi.mocked(notifications.show).mockClear();
  queryClient.setQueryData(LIST, {
    pages: [{ items: [row("r1", { due: "2026-11-01" }), row("r2", { due: "2026-11-05" })], meta: {} }],
    pageParams: [undefined],
  });
  queryClient.setQueryData(DETAIL, cached("r2"));
});
afterEach(cleanup);

describe("a timeline reorder racing another edit to the same row", () => {
  it.each(["accepted", "rejected"] as const)(
    "converges with another editor when the local reorder is %s",
    async (outcome) => {
      const receive = subscribeToRowEvents();
      const original = cached("r2");
      const finalPosition = outcome === "accepted" ? "local" : "remote";
      vi.mocked(getRowInfo).mockResolvedValue({ ...original, position: finalPosition });
      let finish!: () => void;
      vi.mocked(reorderRow).mockReturnValue(new Promise<void>((resolve, reject) => {
        finish = outcome === "accepted" ? resolve : () => reject(new Error("Request failed"));
      }));
      const { result } = renderHook(() => useReorderRowMutation(), { wrapper });
      const move = result.current.mutateAsync({ pageId: "p1", rowId: "r2", position: "local" })
        .catch(() => undefined);
      await waitFor(() => expect(reorderRow).toHaveBeenCalledOnce());
      receive({ operation: "base:row:reordered", rowId: "r2", position: "remote" });
      expect(waitingRows().map((copy) => copy?.position)).toEqual(["local", "local"]);
      finish();
      await act(() => move);
      await waitFor(() => {
        expect(waitingRows().map((copy) => copy?.position)).toEqual([finalPosition, finalPosition]);
      });
    },
  );

  it("keeps computed cells from a pending edit when a later drop only saves position", async () => {
    const original = cached("r2");
    const edited = { ...original, cells: { ...original.cells, title: "Revised", computed: 8 } };
    let finish!: () => void;
    vi.mocked(updateRow).mockReturnValue(new Promise((resolve) => { finish = () => resolve(edited); }));
    vi.mocked(reorderRow).mockResolvedValue(undefined);
    vi.mocked(getRowInfo).mockResolvedValue({ ...edited, position: "new" });
    const { result } = renderHook(() => ({ edit: useUpdateRowMutation(), reorder: useReorderRowMutation() }), { wrapper });
    const edit = result.current.edit.mutateAsync({ pageId: "p1", rowId: "r2", cells: { title: "Revised" } });
    await waitFor(() => expect(updateRow).toHaveBeenCalledOnce());
    const reorder = result.current.reorder.mutateAsync({ pageId: "p1", rowId: "r2", position: "new" });
    await waitFor(() => expect(cached("r2").position).toBe("new"));
    finish();
    await act(() => Promise.all([edit, reorder]));
    for (const copy of waitingRows()) {
      expect(copy).toMatchObject({ cells: edited.cells, position: "new" });
    }
  });
});

describe("useRescheduleRowMutation", () => {
  it.each([later, move.updatedAt])(
    "keeps a later live move stamped %s when the earlier response arrives",
    async (updatedAt) => {
      const receive = subscribeToRowEvents();
      const finish = await delayMoveResponse();
      const stamp = { updatedAt, lastUpdatedById: "other-editor" };
      receive({
        operation: "base:rows:rescheduled",
        rows: [{ id: "r2", cells: { due: "2026-11-30", formula: 8 } }],
        ...stamp,
      });

      await finish();

      for (const copy of waitingRows()) {
        expect(copy).toMatchObject({ cells: { due: "2026-11-30", formula: 8 }, ...stamp });
      }
      expect(cached("r1")).toMatchObject({ cells: input.cells, updatedAt: move.updatedAt });
    },
  );

  it("recovers the moved date alongside a newer live title edit in the list and the open row", async () => {
    const receive = subscribeToRowEvents();
    const stamp = { updatedAt: later, lastUpdatedById: "other-editor" };
    const latest = { ...cached("r2"), cells: { due: "2026-11-24", title: "Renamed" }, ...stamp };
    const readList = vi.fn().mockResolvedValue({
      pages: [{ items: [row("r1", input.cells), latest], meta: {} }], pageParams: [undefined],
    });
    const readRow = vi.fn().mockResolvedValue(latest);
    observeRowCaches(readList, readRow);
    const finish = await delayMoveResponse();
    receive({
      operation: "base:row:updated",
      rowId: "r2",
      updatedCells: { title: "Renamed" },
      ...stamp,
    });

    await finish();

    for (const copy of waitingRows()) {
      expect(copy).toMatchObject({ cells: { title: "Renamed" }, ...stamp });
    }
    await waitFor(() => expect(waitingRows()).toEqual([latest, latest]));
    expect(readList).toHaveBeenCalledTimes(1);
    expect(readRow).toHaveBeenCalledTimes(1);
  });

  it("keeps a live move that arrives during the list and row refresh for an earlier response", async () => {
    const receive = subscribeToRowEvents();
    const renamed = {
      ...cached("r2"), cells: { title: "Renamed", due: "2026-11-24" }, updatedAt: later,
      lastUpdatedById: "other-editor",
    };
    const moved = {
      ...renamed, cells: { ...renamed.cells, due: "2026-11-30" }, updatedAt: "2026-11-12T13:00:00.000Z",
    };
    const list = (record: IBaseRow) => ({
      pages: [{ items: [record], meta: {} }], pageParams: [undefined],
    });
    let finishList!: (data: ReturnType<typeof list>) => void;
    let finishRow!: (data: IBaseRow) => void;
    const readList = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => (finishList = resolve)))
      .mockResolvedValue(list(moved));
    const readRow = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => (finishRow = resolve)))
      .mockResolvedValue(moved);
    observeRowCaches(readList, readRow);
    const finish = await delayMoveResponse();
    receive({
      operation: "base:row:updated", rowId: renamed.id, updatedCells: { title: "Renamed" },
      updatedAt: renamed.updatedAt, lastUpdatedById: renamed.lastUpdatedById,
    });
    await finish();
    await waitFor(() => expect(readList).toHaveBeenCalledTimes(1));
    expect(readRow).toHaveBeenCalledTimes(1);

    receive({
      operation: "base:rows:rescheduled", rows: [{ id: moved.id, cells: { due: "2026-11-30" } }],
      updatedAt: moved.updatedAt, lastUpdatedById: moved.lastUpdatedById,
    });
    await act(async () => {
      finishList(list(renamed));
      finishRow(renamed);
    });
    expect(waitingRows()).toEqual([moved, moved]);
  });

  it("preserves a waiting row's optimistic edit until its own request settles", async () => {
    const receive = subscribeToRowEvents();
    const finish = await delayMoveResponse();
    const latest = { ...cached("r2"), cells: { due: "2026-11-30", formula: 8 }, updatedAt: later };
    const subsequent = {
      ...latest, cells: { due: "2026-12-02", formula: 9 },
      updatedAt: "2026-11-12T13:00:00.000Z", lastUpdatedById: "other-editor",
    };
    let reply!: (result: IBaseRow) => void;
    let finishRead!: (result: IBaseRow) => void;
    vi.mocked(updateRow).mockReturnValue(new Promise((resolve) => (reply = resolve)));
    vi.mocked(getRowInfo)
      .mockReturnValueOnce(new Promise((resolve) => (finishRead = resolve)))
      .mockResolvedValue(subsequent);
    const { result } = renderHook(() => useUpdateRowMutation(), { wrapper });
    let done!: Promise<IBaseRow>;
    act(() => {
      done = result.current.mutateAsync({
        pageId: "p1", rowId: "r2", cells: { due: "2026-11-30" },
      });
    });
    await waitFor(() => expect(updateRow).toHaveBeenCalledTimes(1));

    await finish();
    const pendingDates = waitingRows().map((copy) => copy?.cells.due);
    const readsBeforeSettle = vi.mocked(getRowInfo).mock.calls.length;
    reply(latest);
    await act(() => done);

    expect(pendingDates).toEqual(["2026-11-30", "2026-11-30"]);
    expect(readsBeforeSettle).toBe(0);
    expect(getRowInfo).toHaveBeenCalledWith("r2", "p1");
    expect(waitingRows()).toEqual([latest, latest]);

    receive({
      operation: "base:rows:rescheduled",
      rows: [{ id: "r2", cells: subsequent.cells }],
      updatedAt: subsequent.updatedAt,
      lastUpdatedById: subsequent.lastUpdatedById,
    });
    await act(async () => finishRead(latest));
    expect(waitingRows()).toEqual([subsequent, subsequent]);
  });

  it("patches the dragged row before the reply and the moved rows from it", async () => {
    const finish = await delayMoveResponse();
    expect(cached("r1").cells.due).toBe("2026-11-20");
    expect(cached("r2").cells.due).toBe("2026-11-05");
    expect(rescheduleRow).toHaveBeenCalledWith(
      expect.objectContaining({ ...input, requestId: expect.any(String) }),
    );

    await finish();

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
