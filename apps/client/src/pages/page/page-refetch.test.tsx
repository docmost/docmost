import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AxiosError } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/main";
import BasePage from "@/ee/base/pages/base-page";
import { getPageById } from "@/features/page/services/page-service";
import SpaceHomePageView from "@/features/space/components/space-home-page-view";
import Page from "./page";

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient({
    defaultOptions: {
      queries: { retry: false, retryDelay: 0, staleTime: Infinity, refetchOnMount: false },
    },
  }),
}));
vi.mock("@/features/page/services/page-service", () => ({
  getPageById: vi.fn(),
  visitPage: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/ee/base/components/base-view", () => ({
  BasePageView: () => "Open content",
  BaseView: () => "Open content",
}));
vi.mock("@/ee/base/queries/base-query", async (original) => ({
  ...(await original<object>()),
  useBaseQuery: () => ({ isSuccess: false }),
}));
vi.mock("@/features/editor/full-editor", () => ({ FullEditor: () => "Open content" }));
vi.mock("@/features/editor/title-editor", () => ({ TitleEditor: () => null }));
vi.mock("@/features/page/components/header/page-header", () => ({ default: () => null }));
vi.mock("@/features/page-history/components/history-modal", () => ({ default: () => null }));
vi.mock("@/features/comment/hooks/use-comment-deep-link", () => ({
  useCommentDeepLink: () => {},
}));

const space = { id: "space-1", slug: "general", name: "General" };
const doc = {
  id: "00000000-0000-4000-8000-000000000001",
  slugId: "testPage",
  title: "Notes",
  isBase: false,
  spaceId: space.id,
  space,
};
const base = { ...doc, isBase: true };

const views = [
  ["page", doc, "/s/general/p/notes-testPage", "Error fetching page data."],
  ["base", base, `/base/${doc.id}`, "Failed to load base"],
  ["space home", base, "/home-view", "Fallback"],
] as const;

async function openThenRefetch(page: object, url: string, error: Error) {
  queryClient.setQueryData(["pages", doc.slugId], page);
  queryClient.setQueryData(["pages", doc.id], page);
  queryClient.setQueryData(["space", space.slug], space);
  vi.mocked(getPageById).mockResolvedValue(page as never);
  render(
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/s/:spaceSlug/p/:pageSlug" element={<Page />} />
            <Route path="/base/:pageId" element={<BasePage />} />
            <Route
              path="/home-view"
              element={
                <SpaceHomePageView
                  space={space as never}
                  homePage={{ id: doc.id } as never}
                  fallback="Fallback"
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
  expect(await screen.findByText(/Open content/)).toBeTruthy();
  vi.mocked(getPageById).mockRejectedValue(error);
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: ["pages"] });
    // query updates reach React on the next timer
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const active = queryClient.getQueryCache().find({
    queryKey: ["pages"],
    exact: false,
    type: "active",
  });
  expect(active?.state.status).toBe("error");
}

describe.each(views)("a failed refetch of an open %s", (_name, page, url, errorText) => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it("keeps the content when the network drops", async () => {
    await openThenRefetch(page, url, new AxiosError("Network Error", AxiosError.ERR_NETWORK));
    expect(screen.getByText(/Open content/)).toBeTruthy();
    expect(screen.queryByText(errorText)).toBeNull();
  });

  it.each([403, 404])("removes the content on a %s", async (status) => {
    await openThenRefetch(page, url, Object.assign(new Error("Denied"), { status }));
    expect(screen.queryByText(/Open content/)).toBeNull();
  });
});
