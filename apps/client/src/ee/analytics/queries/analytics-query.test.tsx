import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getPageViewers } from "@/ee/analytics/services/analytics-service";
import type {
  IAnalyticsPeriod,
  IPageViewers,
} from "@/ee/analytics/types/analytics.types";
import { usePageViewersQuery } from "./analytics-query";

vi.mock("@/ee/analytics/services/analytics-service", () => ({
  getPageViewers: vi.fn(),
}));

const period: IAnalyticsPeriod = {
  days: 7,
  timezone: "UTC",
  interval: "day",
  from: "2026-12-08",
  to: "2026-12-14",
  previousFrom: "2026-12-01",
  previousTo: "2026-12-07",
};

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
          disabled: false,
        },
        lastViewedAt: period.to,
        views: 1,
      },
    ],
    nextCursor,
  };
}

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
    () => usePageViewersQuery("page", period, first),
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
  const request = { pageId: "page", days: 7, timezone: "UTC", cursor: "next" };
  expect(
    vi.mocked(getPageViewers).mock.calls.map(([params]) => params),
  ).toEqual([request, request]);

  unmount();
  await waitFor(() => expect(client.getQueryCache().getAll()).toHaveLength(0));
});
