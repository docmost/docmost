import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getUserProfileUrl } from "@/lib/config";
import { MemberAccessModal } from "./member-access-modal";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
    i18n: { language: "en-US" },
  }),
}));

const page = <T,>(items: T[]) => ({
  items,
  meta: {
    limit: 20,
    hasNextPage: false,
    hasPrevPage: false,
    nextCursor: null,
    prevCursor: null,
  },
});

vi.mock("../services/access-overview-service", () => ({
  getMemberAccessSummary: vi.fn(async () => ({ spaceCount: 2, groupCount: 1 })),
  getMemberAccessSpaces: vi.fn(async (params: { query?: string }) =>
    params.query
      ? page([])
      : page([
          {
            id: "s1",
            name: "Product",
            slug: "product",
            logo: null,
            archivedAt: "2026-01-01T00:00:00.000Z",
            role: "admin",
            isDirect: true,
            groups: [{ id: "g1", name: "Engineering" }],
          },
          {
            id: "s2",
            name: "Handbook",
            slug: "handbook",
            logo: null,
            archivedAt: null,
            role: "reader",
            isDirect: false,
            groups: [{ id: "g1", name: "Engineering" }],
          },
          {
            id: "s3",
            name: "Jane Cooper",
            slug: "jane-cooper",
            logo: null,
            archivedAt: null,
            isPersonal: true,
            role: "writer",
            isDirect: true,
            groups: [],
          },
        ]),
  ),
  getMemberAccessGroups: vi.fn(async () =>
    page([
      { id: "g1", name: "Engineering", isDefault: false, memberCount: 4, spaceCount: 6 },
    ]),
  ),
}));

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MemberAccessModal", () => {
  it("shows a member's spaces and groups", async () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <MantineProvider env="test">
            <MemberAccessModal
              opened
              onClose={() => {}}
              member={{
                id: "u1",
                name: "Jane Cooper",
                email: "jane@example.com",
                avatarUrl: "",
                role: "member",
              }}
            />
          </MantineProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Access for Jane Cooper")).toBeTruthy();
    expect(await screen.findByRole("tab", { name: "Spaces 2" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Groups 1" })).toBeTruthy();
    expect(await screen.findByText("Full access")).toBeTruthy();
    expect(screen.getByText("Archived")).toBeTruthy();
    expect(screen.getByText("Direct, via Engineering")).toBeTruthy();
    expect(screen.getAllByText("Personal space")).toHaveLength(1);
    expect(screen.getByRole("dialog").querySelectorAll("a")).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "View profile" }).getAttribute("href"),
    ).toBe(getUserProfileUrl("u1"));

    fireEvent.click(screen.getByRole("tab", { name: "Groups 1" }));
    expect(await screen.findByText("Grants access to 6 spaces")).toBeTruthy();
  });

  it("does not claim the member has no access when a search finds nothing", async () => {
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <MantineProvider env="test">
            <MemberAccessModal
              opened
              onClose={() => {}}
              member={{
                id: "u1",
                name: "Jane Cooper",
                email: "jane@example.com",
                avatarUrl: "",
                role: "member",
              }}
            />
          </MantineProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByPlaceholderText("Search spaces"), {
      target: { value: "zzz" },
    });

    expect(await screen.findByText("No results found")).toBeTruthy();
    expect(screen.queryByText("This member has no space access.")).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("Search spaces"), {
      target: { value: "" },
    });
    expect(screen.queryByText("This member has no space access.")).toBeNull();
    expect(await screen.findByText("Full access")).toBeTruthy();
  });
});
