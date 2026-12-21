import { MantineProvider } from "@mantine/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelmetProvider } from "react-helmet-async";
import { useUnifiedSearch } from "@/features/search/hooks/use-unified-search";
import SearchPage from "./search-page";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (value: string) => value,
    i18n: { language: "en-US" },
  }),
}));

vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => false }));

vi.mock("@/features/search/hooks/use-unified-search", () => ({
  useUnifiedSearch: vi.fn(),
}));

vi.mock("@/features/space/queries/space-query", () => ({
  useGetSpacesQuery: () => ({
    data: { items: [{ id: "space-1", name: "Engineering" }] },
  }),
  useUnlistedSpaceQuery: (spaceId: string | null) => ({
    data:
      spaceId === "space-2"
        ? { id: "space-2", name: "Old projects" }
        : undefined,
  }),
}));

const pageResult = (id: string) => ({
  id,
  slugId: `${id}-slug`,
  title: id,
  icon: null,
  updatedAt: "2026-01-01T00:00:00Z",
  highlight: "",
  space: { slug: "eng", name: "Engineering" },
  breadcrumbs: [],
});

function mockResults(count: number) {
  vi.mocked(useUnifiedSearch).mockReturnValue({
    data: Array.from({ length: count }, (_, i) => pageResult(`page-${i}`)),
    isLoading: false,
    isError: false,
  } as any);
}

const lastSearch = () => vi.mocked(useUnifiedSearch).mock.lastCall?.[0];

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

function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">
        {location.pathname + location.search}
      </output>
      <button type="button" onClick={() => navigate("/search?q=bar")}>
        Search bar elsewhere
      </button>
    </>
  );
}

function renderSearchPage(url: string) {
  return render(
    <HelmetProvider>
      <MantineProvider env="test">
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route
              path="/search"
              element={
                <>
                  <SearchPage />
                  <LocationProbe />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </MantineProvider>
    </HelmetProvider>,
  );
}

const location = () => screen.getByTestId("location").textContent;

describe("SearchPage", () => {
  beforeEach(() => {
    setMediaMatch();
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.mocked(useUnifiedSearch).mockReset();
    mockResults(25);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens the page number given in the URL", () => {
    renderSearchPage("/search?q=foo&page=3");
    act(() => vi.advanceTimersByTime(300));

    expect(lastSearch()).toMatchObject({ query: "foo", offset: 50 });
    expect(location()).toBe("/search?q=foo&page=3");
  });

  it("asks for the parent pages the result cards show", () => {
    renderSearchPage("/search?q=foo");

    expect(lastSearch()).toMatchObject({ includeBreadcrumbs: true });
  });

  it("follows a new query pushed to the URL while open", () => {
    renderSearchPage("/search?q=foo");

    fireEvent.click(
      screen.getByRole("button", { name: "Search bar elsewhere" }),
    );
    act(() => vi.advanceTimersByTime(300));

    expect(location()).toBe("/search?q=bar");
    expect(lastSearch()).toMatchObject({ query: "bar", offset: 0 });
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("bar");
  });

  it("writes a typed query to the URL and goes back to the first page", () => {
    renderSearchPage("/search?q=foo&page=3");

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "bar" },
    });
    act(() => vi.advanceTimersByTime(300));

    expect(location()).toBe("/search?q=bar");
    expect(lastSearch()).toMatchObject({ query: "bar", offset: 0 });
  });

  it("stops at the last page the server accepts", () => {
    // the server rejects offsets above 200, which page 9 reaches
    renderSearchPage("/search?q=foo&page=9");

    expect(lastSearch()).toMatchObject({ offset: 200 });
    expect(
      screen.getByRole("button", { name: "Next" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("keeps a way back from a page with no results", () => {
    mockResults(0);
    renderSearchPage("/search?q=foo&page=2");

    fireEvent.click(screen.getByRole("button", { name: "Prev" }));

    expect(location()).toBe("/search?q=foo");
  });

  it("names a space from the URL that the space list leaves out", () => {
    renderSearchPage("/search?q=foo&spaceId=space-2");

    expect(screen.getByRole("button", { name: /Old projects/ })).toBeTruthy();
  });

  it("keeps result links side by side, never nested", () => {
    vi.mocked(useUnifiedSearch).mockReturnValue({
      data: [
        {
          ...pageResult("child"),
          breadcrumbs: [
            { id: "root", slugId: "root-slug", title: "Root", icon: "" },
          ],
        },
      ],
      isLoading: false,
      isError: false,
    } as any);
    const { container } = renderSearchPage("/search?q=foo");

    expect(screen.getByRole("link", { name: "Root" })).toBeTruthy();
    expect(container.querySelector("a a")).toBeNull();
  });
});
