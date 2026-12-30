import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act, cleanup, fireEvent, render, screen, within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applySpaceArchiveChange } from "@/features/space/queries/space-query";
import api from "@/lib/api-client";
import { searchSpotlight } from "../constants";
import { SearchSpotlight } from "./search-spotlight";

vi.mock("@/main", () => ({ queryClient: new QueryClient() }));
vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));
vi.mock("@/ee/ai/components/ai-search-result", () => ({
  AiSearchResult: () => null,
}));
vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => true }));
vi.mock("@/i18n", () => ({ default: { language: "en-US" } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { time: string }) =>
      key.replace("{{time}}", values?.time),
  }),
}));

const space = { id: "team", name: "Team", slug: "team" };
const visit = (title: string, day: number) => ({
  id: title,
  slugId: title,
  title,
  space,
  icon: null,
  isBase: false,
  visitedAt: new Date(2026, 2, day, 0, 0).toISOString(),
});
const post = vi.mocked(api.post);
const recent = vi.fn();
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnMount: false } },
});

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 2, 9, 0, 10));
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Element.prototype.scrollIntoView = vi.fn();
  post.mockImplementation(async (url) => {
    if (url === "/pages/recently-viewed") return { data: await recent() };
    if (url === "/spaces") return { data: { items: [space] } };
    if (url === "/search") {
      const item = { id: "id", slugId: "found", title: "Found", space, updatedAt: new Date() };
      return { data: { items: [item] } };
    }
    return { data: { items: [] } };
  });
});

afterEach(() => {
  cleanup();
  searchSpotlight.close();
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  post.mockReset();
  recent.mockReset();
});

function openSearch(spaceId?: string) {
  render(
    <MantineProvider env="test">
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <SearchSpotlight spaceId={spaceId} />
        </QueryClientProvider>
      </MemoryRouter>
    </MantineProvider>,
  );
  expect(recent).not.toHaveBeenCalled();
  act(() => searchSpotlight.open());
}

it("groups by local calendar days and opens a recent base with the keyboard", async () => {
  recent.mockResolvedValue([
    { ...visit("roadmap", 9), isBase: true, title: null },
    visit("Notes", 8),
    visit("Plan", 2),
    visit("Archive", 1),
  ]);
  openSearch();
  const today = await screen.findByRole("group", { name: "Today" });
  const link = within(today).getByRole("link", { name: /Untitled base/ });
  expect(link.getAttribute("href")).toBe("/s/team/p/untitled-roadmap");
  expect(link.tabIndex).toBe(0);
  expect(link.textContent).toMatch(/Untitled base.*Team.*Viewed 10m ago/);
  for (const [group, title] of [
    ["Yesterday", "Notes"],
    ["Previous 7 days", "Plan"],
    ["Older", "Archive"],
  ]) {
    expect(screen.getByRole("group", { name: group }).textContent).toContain(title);
  }
  const input = screen.getByLabelText("Search");
  fireEvent.keyDown(input, { code: "ArrowDown" });
  expect(link.hasAttribute("data-selected")).toBe(true);
  fireEvent.keyDown(input, { code: "Enter" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(post.mock.calls.some(([url]) => url.includes("/analytics/"))).toBe(false);
});

it("limits visits to the selected space and switches immediately on typing or clearing", async () => {
  recent.mockResolvedValue([
    visit("Notes", 9),
    { ...visit("Other", 8), space: { ...space, id: "other" } },
  ]);
  openSearch(space.id);
  const notes = await screen.findByRole("link", { name: /Notes/ });
  expect(notes.textContent).not.toContain(space.name);
  expect(screen.queryByText("Other")).toBeNull();
  const input = screen.getByLabelText("Search");
  fireEvent.change(input, { target: { value: "plan" } });
  expect(screen.queryByText("Notes")).toBeNull();
  await screen.findByText("Found");
  fireEvent.change(input, { target: { value: "" } });
  expect(screen.queryByText("Found")).toBeNull();
  await screen.findByText("Notes");
  expect(post).toHaveBeenCalledWith("/search", {
    query: "plan",
    spaceId: space.id,
  });
});

it.each([
  ["Other", "Notes"],
  ["Notes", "Plan"],
])("continues keyboard navigation after filtering with %s selected", async (selected, next) => {
  recent.mockResolvedValue([
    { ...visit("Other", 9), space: { ...space, id: "other" } },
    visit("Notes", 9),
    visit("Plan", 9),
    visit("Docs", 9),
  ]);
  openSearch();
  await screen.findByText("Notes");
  const input = screen.getByLabelText("Search");
  const down = () => fireEvent.keyDown(input, { code: "ArrowDown" });
  down();
  if (selected === "Notes") down();
  expect(screen.getByText(selected).closest("[data-selected]")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Space: All spaces" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: /Team/ }));
  expect(screen.queryByText("Other")).toBeNull();
  down();
  expect(screen.getByText(next).closest("[data-selected]")).toBeTruthy();
  expect(recent).toHaveBeenCalledTimes(1);
});

it.each(["loading", "loaded"])("refreshes a %s all-spaces list on archive and restore", async (state) => {
  recent.mockResolvedValue([visit("Notes", 9)]);
  if (state === "loading") recent.mockReturnValueOnce(new Promise(() => {}));
  openSearch();
  if (state === "loaded") await screen.findByText("Notes");
  expect(recent).toHaveBeenCalledTimes(1);
  recent.mockResolvedValueOnce([]);
  act(() => applySpaceArchiveChange(client, space.id, new Date(), null));
  await screen.findByText("Start typing to search...");
  act(() => applySpaceArchiveChange(client, space.id, null, null));
  await screen.findByText("Notes");
});

it("shows filter matches and the attachment prompt instead of recent pages", async () => {
  recent.mockResolvedValue([visit("Notes", 9)]);
  openSearch();
  await screen.findByText("Notes");
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Verified only" }));
  await screen.findByText("Found");
  expect(screen.queryByText("Notes")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Type: Pages" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Attachments" }));
  await screen.findByText("Start typing to search...");
  expect(recent).toHaveBeenCalledTimes(1);
});

it("does not expose a previous result while rechecking access on reopen", async () => {
  recent.mockResolvedValueOnce([visit("Restricted", 9)]).mockResolvedValueOnce([]);
  openSearch();
  await screen.findByText("Restricted");
  act(() => searchSpotlight.close());
  act(() => searchSpotlight.open());
  expect(screen.queryByText("Restricted")).toBeNull();
  await screen.findByText("Start typing to search...");
  expect(recent).toHaveBeenCalledTimes(2);
});
