import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/main";
import { getPageById, visitPage } from "@/features/page/services/page-service";
import type { IPage } from "@/features/page/types/page.types";
import { getBaseInfo } from "@/ee/base/services/base-service";
import BasePage from "@/ee/base/pages/base-page";
import Page from "./page";

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  }),
}));
vi.mock("@/ee/base/services/base-service", () => ({ getBaseInfo: vi.fn() }));
vi.mock("@/features/page/services/page-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/page/services/page-service")>()),
  getPageById: vi.fn(),
  visitPage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/features/editor/full-editor", () => ({
  FullEditor: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock("@/features/editor/title-editor", () => ({ TitleEditor: () => null }));
vi.mock("@/features/page/components/header/page-header", () => ({
  default: () => null,
}));
vi.mock("@/features/page-history/components/history-modal", () => ({
  default: () => null,
}));
vi.mock("@/features/comment/hooks/use-comment-deep-link", () => ({
  useCommentDeepLink: () => {},
}));

const space = {
  id: "space-1",
  slug: "general",
  membership: { permissions: [{ action: "edit", subject: "page" }] },
};
const page = {
  id: "00000000-0000-4000-8000-000000000001",
  slugId: "testBase",
  title: "Triage",
  isBase: true,
  deletedAt: new Date(),
  space,
};

function openPage(url: string) {
  render(
    <MantineProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/s/:spaceSlug/p/:pageSlug" element={<Page />} />
            <Route path="/base/:pageId" element={<BasePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe("opening pages and bases", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    queryClient.setQueryData(["pages", page.slugId], page);
    queryClient.setQueryData(["pages", page.id], page);
    queryClient.setQueryData(["space", space.slug], space);
    queryClient.setQueryData(["entitlements"], {
      cloud: false,
      tier: "enterprise",
      features: ["bases"],
    });
    vi.mocked(getBaseInfo).mockRejectedValue(new Error("Base not found"));
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("waits to mount the editor until the imported body is ready, then stops polling", async () => {
    vi.useFakeTimers();
    const pending = { ...page, isBase: false, deletedAt: null, isImporting: true };
    queryClient.setQueryData(["pages", page.slugId], pending);
    queryClient.setQueryData(["pages", page.id], pending);
    vi.mocked(getPageById).mockResolvedValue({
      ...pending,
      isImporting: false,
      content: "The original Notion body",
    } as IPage);

    openPage(`/s/general/p/triage-${page.slugId}`);
    expect(screen.getByText("This page is being imported")).toBeTruthy();
    expect(getPageById).not.toHaveBeenCalled();
    expect(visitPage).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(screen.getByText("The original Notion body")).toBeTruthy();
    expect(screen.queryByText("This page is being imported")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(getPageById).toHaveBeenCalledTimes(1);
    expect(visitPage).toHaveBeenCalledExactlyOnceWith(page.id);
  });

  it.each([`/s/general/p/triage-${page.slugId}`, `/base/${page.id}`])(
    "shows the page trash banner without loading base data at %s",
    (url) => {
      openPage(url);

      expect(screen.getByText(/moved this page to Trash/)).toBeTruthy();
      expect(
        screen.getAllByRole("button", { name: "Restore page" }).length,
      ).toBeGreaterThan(0);
      expect(getBaseInfo).not.toHaveBeenCalled();
    },
  );
});
