import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, expect, it, vi } from "vitest";
import RecentChanges from "./recent-changes";

const space = { id: "space", slug: "finance", name: "Finance" };
const self = { id: "self", name: "Alex Morgan", avatarUrl: null };
const amara = { id: "amara", name: "Amara Chen", avatarUrl: null };
const pages = [
  { title: "Intro", lastUpdatedBy: self },
  { title: "Budget", isBase: true, lastUpdatedBy: amara },
  { title: "Archive", lastUpdatedBy: null },
].map((page) => ({
  id: page.title,
  slugId: page.title,
  space,
  updatedAt: "2026-11-18",
  ...page,
}));

vi.mock("@/features/page/queries/page-query.ts", () => ({
  useRecentChangesQuery: () => ({ data: { pages: [{ items: pages }] } }),
}));
vi.mock("@/lib/time.ts", () => ({ formattedDate: (date: string) => date }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeAll(() => {
  window.matchMedia ??= (media) => ({
    media,
    matches: false,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

it.each([undefined, space.id])(
  "names the last editor and the update date under each title (spaceId=%s)",
  (spaceId) => {
    render(
      <MantineProvider env="test">
        <MemoryRouter>
          <RecentChanges spaceId={spaceId} />
        </MemoryRouter>
      </MantineProvider>,
    );

    const rows = screen.getAllByRole("row").map((row) => [
      within(row).getAllByRole("link")[0].textContent,
      within(row).getByText(/2026-11-18/).textContent,
    ]);
    expect(rows).toEqual([
      ["Intro", "Alex Morgan · 2026-11-18"],
      ["Budget", "Amara Chen · 2026-11-18"],
      ["Archive", "2026-11-18"],
    ]);
    expect(
      ["Alex Morgan", "Amara Chen"].map((name) =>
        screen.getByRole("link", { name }).getAttribute("href"),
      ),
    ).toEqual(["/people/self", "/people/amara"]);
  },
);
