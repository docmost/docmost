import { act, cleanup, render, renderHook, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RescheduleRowResult } from "@/ee/base/types/base.types";

const notice = vi.hoisted(() => ({ show: vi.fn(), update: vi.fn(), hide: vi.fn() }));
const undo = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
  }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: notice }));
vi.mock("@/ee/base/queries/base-row-query", () => ({
  useUndoRescheduleMutation: () => ({ mutate: undo.mutate }),
}));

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

const setup = (viewId = "v1") =>
  renderHook((props: { viewId: string }) => useTimelineUndo({ pageId: "p1", ...props }), {
    initialProps: { viewId },
  });

const shownMessage = () =>
  render(<MantineProvider env="test">{notice.show.mock.calls.at(-1)![0].message}</MantineProvider>);

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Object.values(notice).forEach((fn) => fn.mockReset());
  undo.mutate.mockReset();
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
    shownMessage();
    expect(screen.getByText("Moved Launch and 2 waiting tasks")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("shows nothing when no other task moved", () => {
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(0), "Launch"));
    expect(notice.show).not.toHaveBeenCalled();
  });

  it("sends the reply's rows on Undo and says how many were restored", async () => {
    undo.mutate.mockImplementation((_input, options) =>
      options.onSuccess({ rows: [], restored: 3, skipped: 0, updatedAt: "" }),
    );
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    shownMessage();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo.mutate).toHaveBeenCalledWith(
      {
        pageId: "p1",
        viewId: "v1",
        rows: [
          { rowId: "r1", before: { due: "a" }, after: { due: "b" } },
          { rowId: "r2", before: { due: "c" }, after: { due: "d" } },
        ],
      },
      expect.any(Object),
    );
    await waitFor(() =>
      expect(notice.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: "timeline-undo-v1", message: "Restored 3 tasks" }),
      ),
    );
  });

  it("names the rows that kept their dates when some changed since", async () => {
    undo.mutate.mockImplementation((_input, options) =>
      options.onSuccess({ rows: [], restored: 2, skipped: 1, updatedAt: "" }),
    );
    const { result: hook } = setup();
    act(() => hook.current.showUndo(result(2), "Launch"));
    shownMessage();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(notice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Restored 2 tasks. 1 changed since and kept their dates.",
        }),
      ),
    );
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
