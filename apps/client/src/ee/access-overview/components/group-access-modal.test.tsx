import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupAccessModal } from "./group-access-modal";
import { IGroup } from "@/features/group/types/group.types";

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
  getGroupAccessSummary: vi.fn(async () => ({ spaceCount: 2, memberCount: 25 })),
  getGroupAccessSpaces: vi.fn(async () =>
    page([
      {
        id: "s1",
        name: "Product",
        slug: "product",
        logo: null,
        archivedAt: null,
        role: "admin",
      },
      {
        id: "s2",
        name: "Handbook",
        slug: "handbook",
        logo: null,
        archivedAt: null,
        role: "reader",
      },
    ]),
  ),
}));

vi.mock("@/features/group/services/group-service", () => ({
  getGroupMembers: vi.fn(async () =>
    page([
      {
        id: "u1",
        name: "Jane Cooper",
        email: "jane@example.com",
        avatarUrl: "",
      },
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

describe("GroupAccessModal", () => {
  it("shows a group's spaces and members", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider env="test">
          <GroupAccessModal
            opened
            onClose={() => {}}
            group={
              { id: "g1", name: "Engineering", memberCount: 24 } as IGroup
            }
          />
        </MantineProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText("Access for Engineering")).toBeTruthy();
    expect(await screen.findByRole("tab", { name: "Spaces 2" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Members 25" })).toBeTruthy();
    expect(screen.getByText("25 members")).toBeTruthy();
    expect(screen.queryByText("24 members")).toBeNull();
    expect(await screen.findByText("Full access")).toBeTruthy();
    expect(screen.getByText("Can view")).toBeTruthy();
    expect(screen.queryByText(/Direct|Via/)).toBeNull();
    expect(screen.getByRole("dialog").querySelectorAll("a")).toHaveLength(0);

    fireEvent.click(screen.getByRole("tab", { name: "Members 25" }));
    expect(await screen.findByText("Jane Cooper")).toBeTruthy();
    expect(screen.getByText("jane@example.com")).toBeTruthy();
    expect(screen.getByRole("dialog").querySelectorAll("a")).toHaveLength(0);
  });
});
