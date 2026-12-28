import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  getPageAnalytics,
  getPageAnalyticsSummary,
  getPageViewers,
  getSpacePages,
} from "@/ee/analytics/services/analytics-service";
import type {
  IAnalyticsPeriod,
  IPageViewers,
} from "@/ee/analytics/types/analytics.types";
import {
  usePageAnalyticsQuery,
  usePageAnalyticsSummaryQuery,
  usePageViewersQuery,
  useSpacePagesQuery,
} from "./analytics-query";

vi.mock("@/ee/analytics/services/analytics-service", () => ({
  getPageAnalytics: vi.fn(),
  getPageAnalyticsSummary: vi.fn(),
  getPageViewers: vi.fn(),
  getSpacePages: vi.fn(),
}));

it("keeps each page's byline count separate when navigating", async () => {
  const client = new QueryClient();
  vi.mocked(getPageAnalyticsSummary)
    .mockResolvedValueOnce({ viewers: 12 })
    .mockResolvedValueOnce({ viewers: 0 });

  const { result, rerender, unmount } = renderHook(
    usePageAnalyticsSummaryQuery,
    {
      initialProps: "first",
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.data?.viewers).toBe(12));
  rerender("second");
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.data?.viewers).toBe(0));
  rerender("first");
  expect(result.current.data?.viewers).toBe(12);
  expect(getPageAnalyticsSummary).toHaveBeenCalledTimes(2);

  unmount();
  client.clear();
});

const period: IAnalyticsPeriod = {
  days: 7,
  timezone: "UTC",
  interval: "day",
  from: "2026-12-08",
  to: "2026-12-14",
  previousFrom: "2026-12-01",
  previousTo: "2026-12-07",
};

it("keeps the previous period while loading only within the same space", async () => {
  const client = new QueryClient();
  vi.mocked(getSpacePages)
    .mockResolvedValueOnce({ period, items: [] })
    .mockImplementation(() => new Promise(() => {}));

  const { result, rerender, unmount } = renderHook(
    ({ id, days }) => useSpacePagesQuery(id, { days, timezone: "UTC" }),
    {
      initialProps: { id: "first", days: period.days },
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  rerender({ id: "first", days: 28 });
  expect(result.current.isPlaceholderData).toBe(true);
  rerender({ id: "second", days: 28 });
  expect(result.current.data).toBeUndefined();
  unmount();
  client.clear();
});

function viewerPage(id: string, nextCursor: string | null): IPageViewers {
  return {
    limit: 50,
    items: [
      {
        user: {
          id,
          name: id,
          email: `${id}@example.com`,
          avatarUrl: null,
          deleted: false,
        },
        lastViewedAt: period.to,
        views: 1,
      },
    ],
    nextCursor,
  };
}

it("reuses the page report on reopen and refreshes it after five minutes", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false } },
  });
  const report = {
    period,
    totals: { viewers: 1, views: 2, pages: 1 },
    previousTotals: null,
    series: [],
    viewers: viewerPage("first", null),
  };
  vi.mocked(getPageAnalytics).mockResolvedValue(report);
  const params = { days: period.days, timezone: period.timezone };
  const open = () =>
    renderHook(() => usePageAnalyticsQuery("page", params), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

  const first = open();
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
  vi.useFakeTimers({ now: first.result.current.dataUpdatedAt });
  try {
    first.unmount();
    vi.advanceTimersByTime(5 * 60_000 - 1);
    const reopened = open();
    expect(reopened.result.current.data).toEqual(report);
    expect(getPageAnalytics).toHaveBeenCalledTimes(1);
    reopened.unmount();

    vi.advanceTimersByTime(1);
    const stale = open();
    expect(getPageAnalytics).toHaveBeenCalledTimes(2);
    stale.unmount();
  } finally {
    client.clear();
    vi.useRealTimers();
  }
});

it("starts with the report viewers, retries the same cursor and releases the list on close", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const first = viewerPage("first", "next");
  const last = viewerPage("last", null);
  vi.mocked(getPageViewers)
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce(last);

  const { result, unmount } = renderHook(
    () => usePageViewersQuery("page", { ...period, days: "all" }, first),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  expect(result.current.data.pages).toEqual([first]);
  expect(result.current.hasNextPage).toBe(true);
  expect(result.current.isFetchNextPageError).toBe(false);
  expect(getPageViewers).not.toHaveBeenCalled();

  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));
  expect(result.current.data.pages).toEqual([first]);

  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  expect(result.current.data.pages).toEqual([first, last]);
  const request = {
    pageId: "page",
    days: "all",
    timezone: "UTC",
    cursor: "next",
  };
  expect(
    vi.mocked(getPageViewers).mock.calls.map(([params]) => params),
  ).toEqual([request, request]);

  unmount();
  await waitFor(() => expect(client.getQueryCache().getAll()).toHaveLength(0));
});
