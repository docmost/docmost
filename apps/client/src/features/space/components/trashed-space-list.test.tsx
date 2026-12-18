import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ISpace } from "@/features/space/types/space.types.ts";
import SpaceStatusFilter from "./space-status-filter";
import TrashedSpaceList from "./trashed-space-list";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (value: string, options?: { name?: string; count?: number }) =>
      value
        .replace("{{name}}", options?.name ?? "")
        .replace("{{count}}", String(options?.count ?? "")),
    i18n: { language: "en-US" },
  }),
}));

vi.mock("@/i18n.ts", () => ({
  default: { language: "en-US", t: (value: string) => value },
}));

const spaces = [
  {
    id: "a",
    name: "A",
    description: "",
    deletedAt: new Date(2026, 10, 2),
    deletedBy: { id: "u", name: "Ada", avatarUrl: "" },
    permissions: { canRestore: true, canPermanentlyDelete: false },
  },
  {
    id: "b",
    name: "B",
    description: "",
    deletedAt: new Date(2026, 10, 2),
    deletedBy: null,
    permissions: { canRestore: true, canPermanentlyDelete: true },
  },
] as ISpace[];

vi.mock("@/features/space/queries/space-query.ts", () => ({
  useTrashedSpacesQuery: () => ({
    data: { items: spaces, meta: { hasPrevPage: false, hasNextPage: false } },
    isLoading: false,
  }),
  useRestoreSpaceMutation: () => ({ mutate: vi.fn(), isPending: false }),
  usePermanentlyDeleteSpaceMutation: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

function setMediaMatch() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">{children}</MantineProvider>
    </QueryClientProvider>
  );
}

describe("trashed spaces", () => {
  beforeEach(() => {
    setMediaMatch();
    window.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(cleanup);

  it("offers permanent delete only when the server allows it", () => {
    render(
      <TrashedSpaceList
        search=""
        cursor={undefined}
        goNext={vi.fn()}
        goPrev={vi.fn()}
      />,
      { wrapper },
    );

    fireEvent.click(screen.getByRole("button", { name: "Actions for A" }));
    expect(screen.getByRole("menuitem", { name: "Restore" })).toBeTruthy();
    expect(
      screen.queryByRole("menuitem", { name: "Permanently delete" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Actions for A" }));
    fireEvent.click(screen.getByRole("button", { name: "Actions for B" }));
    expect(
      screen.getByRole("menuitem", { name: "Permanently delete" }),
    ).toBeTruthy();
  });

  it("shows Unknown when the trashing user is gone", () => {
    render(
      <TrashedSpaceList
        search=""
        cursor={undefined}
        goNext={vi.fn()}
        goPrev={vi.fn()}
      />,
      { wrapper },
    );

    const rowB = screen.getByRole("button", { name: "Actions for B" }).closest("tr") as HTMLElement;
    expect(rowB.textContent).toContain("Unknown");
    const rowA = screen.getByRole("button", { name: "Actions for A" }).closest("tr") as HTMLElement;
    expect(rowA.textContent).not.toContain("Unknown");
  });

  it("offers Trash in the status filter only when asked", () => {
    const { unmount } = render(
      <SpaceStatusFilter status="active" onChange={vi.fn()} />,
      { wrapper },
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Status" }));
    expect(screen.queryByRole("option", { name: "Trash" })).toBeNull();
    unmount();

    render(<SpaceStatusFilter status="active" onChange={vi.fn()} showTrash />, {
      wrapper,
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Status" }));
    expect(screen.getAllByRole("option").at(-1)?.textContent).toContain(
      "Trash",
    );
  });
});
