import { act, cleanup, render, renderHook, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RescheduleRowResult, UndoRescheduleResult } from "@/ee/base/types/base.types";

type Notice = { id?: string; message?: ReactNode; autoClose?: number; onClose?: () => void };

// behaves like Mantine's store: a live id can't be shown twice, hide calls onClose, update skips closed ids
const notice = vi.hoisted(() => {
  const open = new Map<string, Notice>();
  let created = 0;
  return {
    open,
    show: vi.fn((data: Notice) => {
      const id = data.id ?? `notice-${(created += 1)}`;
      if (!open.has(id)) open.set(id, { ...data, id });
      return id;
    }),
    update: vi.fn((data: Notice) => {
      const current = data.id === undefined ? undefined : open.get(data.id);
      if (current) open.set(data.id!, { ...current, ...data });
      return data.id;
    }),
    hide: vi.fn((id: string) => {
      const current = open.get(id);
      open.delete(id);
      current?.onClose?.();
      return id;
    }),
  };
});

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
// the app's own en-US copy, so singular and plural forms resolve as they do in the app
vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const { default: translation } = await import("../../../../../public/locales/en-US/translation.json");
  const i18n = createInstance();
  await i18n.init({
    lng: "en-US",
    resources: { "en-US": { translation } },
    interpolation: { escapeValue: false },
  });
  const t = i18n.t.bind(i18n);
  return { useTranslation: () => ({ t }) };
});
vi.mock("@mantine/notifications", () => ({ notifications: notice }));

import { queryClient } from "@/main.tsx";
import { undoReschedule } from "@/ee/base/services/base-service";
import { useTimelineUndo } from "./use-timeline-undo";

const result = (moved: number): RescheduleRowResult => ({
  rows: [
    { rowId: "r1", cells: {}, before: { due: "a" }, after: { due: "b" } },
    { rowId: "r2", cells: {}, before: { due: "c" }, after: { due: "d" } },
  ],
  moved,
  loop: false,
  updatedAt: "2026-11-29T00:00:00Z",
});
const restored = (count: number, skipped = 0): UndoRescheduleResult => ({
  rows: [],
  restored: count,
  skipped,
  updatedAt: "2026-11-29T00:00:01Z",
});

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

const setup = (viewId = "v1") =>
  renderHook((props: { viewId: string }) => useTimelineUndo({ pageId: "p1", ...props }), {
    initialProps: { viewId },
    wrapper,
  });

const undoNotice = (viewId = "v1") => notice.open.get(`timeline-undo-${viewId}`);
const openMessages = () => Array.from(notice.open.values(), ({ message }) => message);
const renderUndoNotice = () =>
  render(<MantineProvider env="test">{undoNotice()!.message}</MantineProvider>);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  queryClient.clear();
  notice.open.clear();
  notice.show.mockClear();
  notice.update.mockClear();
  notice.hide.mockClear();
  vi.mocked(undoReschedule).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useTimelineUndo", () => {
  it("shows one notice per view with the moved count and an Undo button", () => {
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    expect(notice.show).toHaveBeenCalledWith(
      expect.objectContaining({ id: "timeline-undo-v1", autoClose: 10000 }),
    );
    renderUndoNotice();
    expect(screen.getByText("Moved Launch and 2 waiting tasks")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("shows nothing when no other task moved", () => {
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(0), "Launch"));
    expect(notice.show).not.toHaveBeenCalled();
  });

  it("sends the reply's rows on Undo and says how many were restored", async () => {
    vi.mocked(undoReschedule).mockResolvedValue(restored(3));
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(undoReschedule).toHaveBeenCalledTimes(1));
    expect(undoReschedule).toHaveBeenCalledWith({
      pageId: "p1",
      viewId: "v1",
      rows: [
        { rowId: "r1", before: { due: "a" }, after: { due: "b" } },
        { rowId: "r2", before: { due: "c" }, after: { due: "d" } },
      ],
      requestId: expect.any(String),
    });
    await waitFor(() =>
      expect(notice.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: "timeline-undo-v1", message: "Restored 3 tasks" }),
      ),
    );
  });

  it.each([
    [1, "Restored 1 task. 1 changed since and kept their dates."],
    [2, "Restored 2 tasks. 1 changed since and kept their dates."],
  ])("names the rows that kept their dates when some changed since (%i restored)", async (count, message) => {
    vi.mocked(undoReschedule).mockResolvedValue(restored(count, 1));
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(notice.update).toHaveBeenCalledWith(expect.objectContaining({ message })),
    );
  });

  it("sends one undo for a double click and reports what it restored", async () => {
    const first = deferred<UndoRescheduleResult>();
    vi.mocked(undoReschedule)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(restored(0, 2));
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    const button = screen.getByRole("button", { name: "Undo" });
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => first.resolve(restored(2)));

    await waitFor(() => expect(undoNotice()?.message).toBe("Restored 2 tasks"));
    expect(undoReschedule).toHaveBeenCalledTimes(1);
    expect(openMessages()).not.toContain("Restored 0 tasks. 2 changed since and kept their dates.");
  });

  it("lets Undo be pressed again after a failed attempt", async () => {
    vi.mocked(undoReschedule)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(restored(2));
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    const button = screen.getByRole("button", { name: "Undo" });
    fireEvent.click(button);
    await waitFor(() => expect(undoReschedule).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(openMessages()).toContain("Failed to update row"));
    fireEvent.click(button);
    await waitFor(() => expect(undoReschedule).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(undoNotice()?.message).toBe("Restored 2 tasks"));
  });

  it("shows the result when the reply arrives after the notice closed", async () => {
    const reply = deferred<UndoRescheduleResult>();
    vi.mocked(undoReschedule).mockReturnValue(reply.promise);
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    act(() => {
      notice.hide("timeline-undo-v1");
    });
    await act(async () => reply.resolve(restored(2)));

    await waitFor(() => expect(openMessages()).toEqual(["Restored 2 tasks"]));
  });

  it("keeps a later drag's notice when an earlier Undo reply arrives", async () => {
    const reply = deferred<UndoRescheduleResult>();
    vi.mocked(undoReschedule).mockReturnValue(reply.promise);
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    renderUndoNotice();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    cleanup();
    act(() => {
      hook.current.dismissUndo();
      hook.current.showUndo(result(1), "Review");
    });
    await act(async () => reply.resolve(restored(2)));

    await waitFor(() => expect(openMessages()).toContain("Restored 2 tasks"));
    renderUndoNotice();
    expect(screen.getByText("Moved Review and 1 waiting task")).toBeTruthy();
  });

  it("hides the notice on dismiss, on a view change and on unmount", () => {
    const { result: hook, rerender, unmount } = setup();
    act(() => hook.current.dismissUndo());
    expect(notice.hide).toHaveBeenCalledWith("timeline-undo-v1");
    notice.hide.mockClear();
    rerender({ viewId: "v2" });
    expect(notice.hide).toHaveBeenCalledWith("timeline-undo-v1");
    notice.hide.mockClear();
    unmount();
    expect(notice.hide).toHaveBeenCalledWith("timeline-undo-v2");
  });
});
