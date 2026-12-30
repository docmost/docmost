import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import {
  useWorkspaceOverviewQuery,
  useWorkspaceSearchesQuery,
  useWorkspaceSpacesQuery,
} from "../queries/analytics-query";
import {
  getSpaceMembers,
  getWorkspaceMembers,
  getWorkspaceOverview,
  getWorkspaceSearches,
  getWorkspaceSpaces,
} from "../services/analytics-service";
import type {
  IAnalyticsPeriod,
  ISpaceActivityRow,
} from "../types/analytics.types";
import { MembersTable } from "./members-table";
import { OverviewDashboard } from "./overview-dashboard";
import { PagesTable } from "./pages-table";
import { SearchesPanel } from "./searches-panel";
import { SpacesTable } from "./spaces-table";
import { UserName } from "./user-name";

vi.mock("../services/analytics-service", () => ({
  getSpaceMembers: vi.fn(),
  getWorkspaceMembers: vi.fn(),
  getWorkspaceOverview: vi.fn(),
  getWorkspaceSearches: vi.fn(),
  getWorkspaceSpaces: vi.fn(),
}));
vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (text: string) => text }),
}));

function row(name: string, canAccessSpace: boolean): ISpaceActivityRow {
  return {
    space: {
      id: name,
      name,
      slug: name.toLowerCase(),
      logo: null,
      isPersonal: false,
      archivedAt: null,
    },
    canAccessSpace,
    views: 1,
    viewers: 1,
    pagesViewed: 1,
    lastViewedAt: null,
    edits: 0,
    contributors: 0,
    pagesCreated: 0,
    comments: 0,
  };
}

const period: IAnalyticsPeriod = {
  days: 28,
  timezone: "UTC",
  interval: "day",
  from: "2026-10-01",
  to: "2026-10-29",
  previousFrom: "2026-09-03",
  previousTo: "2026-10-01",
};
const params = { days: period.days, timezone: period.timezone };
const emptyMembers = {
  period,
  items: [],
  total: 0,
  memberCount: 0,
  activeCount: 0,
  page: 1,
  limit: 25,
};

function OverviewReport() {
  const { data, isRefetching } = useWorkspaceOverviewQuery(params);
  return (
    <OverviewDashboard
      data={data}
      isRefetching={isRefetching}
      scope="workspace"
    />
  );
}

function SpacesReport() {
  const { data, isRefetching } = useWorkspaceSpacesQuery(params);
  return <SpacesTable data={data} isRefetching={isRefetching} />;
}

function SearchReport() {
  const { data, isRefetching } = useWorkspaceSearchesQuery(params);
  return <SearchesPanel data={data} isRefetching={isRefetching} />;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderReport(report: ReactNode) {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const store = createStore();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const setRole = (role: string) =>
    store.set(currentUserAtom, { user: { id: "one", role } } as ICurrentUser);
  setRole("owner");
  const { unmount, rerender } = render(report, {
    wrapper: ({ children }) => (
      <MemoryRouter>
        <Provider store={store}>
          <QueryClientProvider client={client}>
            <MantineProvider env="test">{children}</MantineProvider>
          </QueryClientProvider>
        </Provider>
      </MemoryRouter>
    ),
  });
  return {
    setRole,
    rerender,
    cleanup() {
      unmount();
      client.clear();
      store.set(currentUserAtom, null);
    },
  };
}

it("keeps deactivated profiles linked and hides deleted links from members", () => {
  const user = {
    id: "former",
    name: "Former member",
    email: "former@example.com",
    avatarUrl: null,
    deleted: false,
  };
  const removed = {
    ...user,
    id: "removed",
    name: "Deleted user",
    email: null,
    deleted: true,
  };
  const { setRole, cleanup } = renderReport(
    <>
      <UserName user={user} />
      <UserName user={removed} />
    </>,
  );
  expect(
    screen.getByText(removed.name).closest("a")?.getAttribute("href"),
  ).toBe("/people/removed");
  act(() => setRole("member"));
  expect(screen.getByText(user.name).closest("a")?.getAttribute("href")).toBe(
    "/people/former",
  );
  expect(screen.getByText(removed.name).closest("a")).toBeNull();
  cleanup();
});

it.each(["workspace", "space"] as const)(
  "shows %s page and member reports without CSV actions",
  async (scope) => {
    const getMembers =
      scope === "workspace" ? getWorkspaceMembers : getSpaceMembers;
    vi.mocked(getMembers).mockResolvedValueOnce(emptyMembers);
    const { cleanup } = renderReport(
      <>
        <PagesTable
          data={{ period, items: [] }}
          isRefetching={false}
          scope={scope}
        />
        <MembersTable period={params} scope={scope} spaceId="engineering" />
      </>,
    );
    await screen.findByText("No members found");
    expect(screen.getByText("No page activity")).toBeTruthy();
    expect(screen.queryAllByText("Export CSV")).toHaveLength(0);
    cleanup();
  },
);

it("lets a failed report retry and shows the recovered results", async () => {
  vi.mocked(getWorkspaceMembers)
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce(emptyMembers);
  const { cleanup } = renderReport(
    <MembersTable period={params} scope="workspace" />,
  );
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("No members found");
  expect(screen.queryByRole("alert")).toBeNull();
  cleanup();
});

it("returns to the first members page when the period changes and keeps the sort", async () => {
  vi.mocked(getSpaceMembers).mockImplementation(
    async ({ days, page, limit }) => {
      const total = days === 7 ? 1 : 26;
      const start = (page - 1) * limit;
      const items = Array.from(
        { length: Math.min(limit, total - start) },
        (_, i) => ({
          user: {
            id: String(start + i),
            name: `Member ${start + i + 1}`,
            email: null,
            avatarUrl: null,
            deleted: false,
          },
          role: null,
          views: 1,
          pagesViewed: 1,
          edits: 0,
          pagesEdited: 0,
          pagesCreated: 0,
          comments: 0,
          lastActiveAt: period.from,
        }),
      );
      return {
        period: { ...period, days },
        items,
        total,
        memberCount: total,
        activeCount: total,
        page,
        limit,
      };
    },
  );
  const table = (days: 7 | 28) => (
    <MembersTable
      period={{ ...params, days }}
      scope="space"
      spaceId="engineering"
    />
  );
  const { rerender, cleanup } = renderReport(table(28));
  fireEvent.click(screen.getByRole("button", { name: "Member" }));
  fireEvent.click(await screen.findByRole("button", { name: "Next" }));
  await screen.findByText("Member 26");
  rerender(table(7));
  await screen.findByText("Member 1");
  expect(screen.queryByText("Prev")).toBeNull();
  expect(
    screen
      .getByRole("columnheader", { name: "Member" })
      .getAttribute("aria-sort"),
  ).toBe("ascending");
  cleanup();
});

it("links only joined popular spaces and clears owner results on demotion", async () => {
  vi.mocked(getWorkspaceOverview)
    .mockResolvedValueOnce({
      period,
      totals: {
        views: 2,
        viewers: 1,
        pages: 2,
        edits: 0,
        editors: 0,
        pagesEdited: 0,
        pagesCreated: 0,
        comments: 0,
        activeMembers: 1,
      },
      previousTotals: null,
      series: [],
      previousSeries: null,
      memberCount: 1,
      heatmap: [],
      topPages: [],
      topSpaces: [row("Engineering", true), row("Finance", false)],
      topViewers: [],
      topContributors: [],
    })
    .mockImplementation(() => new Promise(() => {}));
  const { setRole, cleanup } = renderReport(<OverviewReport />);
  const joined = await screen.findByText("Engineering");
  expect(joined.closest("a")?.getAttribute("href")).toBe("/s/engineering");
  expect(screen.getByText("Finance").closest("a")).toBeNull();
  act(() => setRole("admin"));
  expect(screen.queryByText("Finance")).toBeNull();
  cleanup();
});

it("links only joined spaces and drops owner-only rows when the role changes", async () => {
  vi.mocked(getWorkspaceSpaces)
    .mockResolvedValueOnce({
      period,
      items: [row("Engineering", true), row("Finance", false)],
    })
    .mockImplementation(() => new Promise(() => {}));
  const { setRole, cleanup } = renderReport(<SpacesReport />);
  const link = await screen.findByRole("link", { name: "Engineering" });
  expect(link.getAttribute("href")).toBe("/s/engineering");
  expect(screen.getByText("Finance").closest("a")).toBeNull();
  expect(screen.queryByText("Export CSV")).toBeNull();
  act(() => setRole("admin"));
  expect(screen.queryByText("Finance")).toBeNull();
  expect(getWorkspaceSpaces).toHaveBeenCalledTimes(2);
  cleanup();
});

it("hides CSV from owners and removes search terms on demotion", async () => {
  const summary = {
    period,
    totals: { searches: 12, searchers: 3, clicks: 6, zeroResults: 1 },
    series: [{ bucket: period.from, searches: 12 }],
    previousTotals: null,
    previousSeries: null,
  };
  const term = {
    query: "roadmap",
    ...summary.totals,
    avgResults: 3,
    lastSearchedAt: period.from,
  };
  vi.mocked(getWorkspaceSearches)
    .mockResolvedValueOnce({
      ...summary,
      permissions: { canViewSearchTerms: true },
      queries: [term],
      zeroResultQueries: [{ ...term, query: "draft" }],
    })
    .mockResolvedValueOnce({
      ...summary,
      permissions: { canViewSearchTerms: false },
      queries: [],
      zeroResultQueries: [],
    });
  const { setRole, cleanup } = renderReport(<SearchReport />);
  await screen.findByText("draft");
  expect(screen.getByText("roadmap")).toBeTruthy();
  expect(screen.queryByText("Export CSV")).toBeNull();

  act(() => setRole("admin"));
  expect(screen.queryByText("roadmap")).toBeNull();
  expect(screen.queryByText("draft")).toBeNull();
  expect(screen.queryByText("Export CSV")).toBeNull();
  await screen.findByText("Members searching");
  expect(screen.getByText("Searches over time")).toBeTruthy();
  expect(screen.queryByText("Top searches")).toBeNull();
  expect(screen.queryByText("Searches with no results")).toBeNull();
  expect(screen.queryByText("Export CSV")).toBeNull();
  expect(getWorkspaceSearches).toHaveBeenCalledTimes(2);
  cleanup();
});
