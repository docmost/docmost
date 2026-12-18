import { MantineProvider } from "@mantine/core";
import { Spotlight } from "@mantine/spotlight";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchSpotlight } from "../constants.ts";
import { SearchSpotlight } from "./search-spotlight";

const pickResult = vi.fn();

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (value: string) => value,
    i18n: { language: "en-US" },
  }),
}));

vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => false }));

vi.mock("../hooks/use-unified-search.ts", () => ({
  useUnifiedSearch: () => ({
    data: [{ id: "page-1", title: "Roadmap" }],
    isFetching: false,
  }),
}));

vi.mock("../../../ee/ai/hooks/use-ai-search.ts", () => ({
  useAiSearch: () => ({
    data: undefined,
    isPending: false,
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    streamingAnswer: "",
    streamingSources: [],
    clearStreaming: vi.fn(),
  }),
}));

vi.mock("./search-spotlight-filters.tsx", () => ({
  SearchSpotlightFilters: () => null,
}));

vi.mock("./search-result-item.tsx", () => ({
  SearchResultItem: ({ result }: { result: { title: string } }) => (
    <Spotlight.Action label={result.title} onClick={pickResult} />
  ),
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
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname + location.search}
    </output>
  );
}

function openWithQuery(query: string) {
  render(
    <MantineProvider env="test">
      <MemoryRouter initialEntries={["/home"]}>
        <SearchSpotlight />
        <LocationProbe />
      </MemoryRouter>
    </MantineProvider>,
  );
  act(() => searchSpotlight.open());
  const input = screen.getByRole("textbox", { name: "Search" });
  fireEvent.change(input, { target: { value: query } });
  return input;
}

const enter = { key: "Enter", code: "Enter" };

describe("SearchSpotlight Enter key", () => {
  beforeEach(() => {
    setMediaMatch();
    pickResult.mockClear();
  });
  afterEach(() => {
    act(() => searchSpotlight.close());
    cleanup();
  });

  it("opens the search page when no result is selected", () => {
    const input = openWithQuery("roadmap");

    fireEvent.keyDown(input, enter);

    expect(screen.getByTestId("location").textContent).toBe(
      "/search?q=roadmap",
    );
  });

  it("opens only the selected result", () => {
    const input = openWithQuery("roadmap");

    fireEvent.keyDown(input, { key: "ArrowDown", code: "ArrowDown" });
    fireEvent.keyDown(input, enter);

    expect(pickResult).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("location").textContent).toBe("/home");
  });

  it("stays put on the Enter that ends an IME composition", () => {
    const input = openWithQuery("roadmap");

    fireEvent.keyDown(input, { ...enter, isComposing: true });

    expect(screen.getByTestId("location").textContent).toBe("/home");
  });
});
