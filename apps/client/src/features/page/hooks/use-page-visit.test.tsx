import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import BasePage from "@/ee/base/pages/base-page";
import api from "@/lib/api-client";
import { usePageVisit } from "./use-page-visit";
import { useRecentlyViewedPagesQuery } from "@/features/page/queries/page-query";

vi.mock("@/main", () => ({ queryClient: new QueryClient() }));
vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));
vi.mock("@/ee/base/components/base-view", () => ({ BasePageView: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrapper = ({ children }: React.PropsWithChildren) => (
  <StrictMode>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  </StrictMode>
);
const page = {
  id: "00000000-0000-4000-8000-000000000001",
  isBase: false,
  deletedAt: null,
};
const space = { archivedAt: null };
const post = vi.mocked(api.post);

afterEach(() => {
  client.clear();
  post.mockReset();
  vi.unstubAllGlobals();
});

it("records the canonical id once per navigation, including a return after a failed load", () => {
  post.mockRejectedValue(new Error("offline"));
  const { rerender } = renderHook(
    ({ route, data }) => usePageVisit(route, data, space),
    { wrapper, initialProps: { route: "slug", data: page } },
  );
  rerender({ route: "slug", data: { ...page } });
  rerender({ route: "slug", data: undefined });
  rerender({ route: "slug", data: page });
  expect(post).toHaveBeenCalledExactlyOnceWith("/pages/visit", { pageId: page.id });

  rerender({ route: "missing", data: undefined });
  rerender({ route: "slug", data: page });
  expect(post).toHaveBeenCalledTimes(2);
});

it("skips missing, trashed and archived pages and waits for the base to load", async () => {
  post.mockRejectedValue(new Error("base unavailable"));
  const { rerender } = renderHook(
    ({ data, parent }) => usePageVisit("slug", data, parent),
    { wrapper, initialProps: { data: page, parent: undefined as typeof space } },
  );
  rerender({ data: { ...page, deletedAt: new Date() }, parent: space });
  rerender({ data: page, parent: { archivedAt: new Date() } });
  expect(post).not.toHaveBeenCalled();

  rerender({ data: { ...page, isBase: true }, parent: space });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(post).not.toHaveBeenCalledWith("/pages/visit", expect.anything());
  post.mockResolvedValue(undefined);
  act(() => client.setQueryData(["bases", page.id], { id: page.id }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/pages/visit", { pageId: page.id }),
  );
});

it.each([true, false])(
  "checks the standalone base's space before recording a visit (archived %s)",
  (archived) => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const slug = "team";
    const base = { ...page, isBase: true, space: { slug } };
    client.setQueryData(["pages", page.id], base);
    client.setQueryData(["bases", page.id], base);
    client.setQueryData(["space", slug], {
      archivedAt: archived ? new Date() : null,
    });
    post.mockResolvedValue(undefined);
    render(
      <MantineProvider env="test">
        <MemoryRouter initialEntries={["/base/" + page.id]}>
          <Routes>
            <Route path="/base/:pageId" element={<BasePage />} />
          </Routes>
        </MemoryRouter>
      </MantineProvider>,
      { wrapper },
    );
    if (archived) {
      expect(post).not.toHaveBeenCalled();
    } else {
      expect(post).toHaveBeenCalledExactlyOnceWith("/pages/visit", {
        pageId: page.id,
      });
    }
  },
);

it("replaces an in-flight first read when the visit succeeds", async () => {
  let finishVisit: () => void;
  post
    .mockImplementationOnce(() => new Promise((resolve) => {
      finishVisit = () => resolve(undefined);
    }))
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ data: [page] });
  renderHook(() => usePageVisit("slug", page, space), { wrapper });
  const { result } = renderHook(() => useRecentlyViewedPagesQuery(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  expect(result.current.isFetching).toBe(true);
  const { signal } = post.mock.calls[1][2];

  await act(async () => finishVisit());
  await waitFor(() => expect(result.current.data).toEqual([page]));
  expect(signal.aborted).toBe(true);
  expect(post).toHaveBeenLastCalledWith(
    "/pages/recently-viewed", undefined, expect.objectContaining({ signal: expect.anything() }),
  );
});
