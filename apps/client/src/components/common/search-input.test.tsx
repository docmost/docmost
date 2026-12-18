import type { ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchInput } from "./search-input";
import fieldClasses from "@/components/ui/search-input.module.css";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const renderInput = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("common SearchInput", () => {
  it("reports the typed value once the debounce delay has passed", () => {
    const onSearch = vi.fn();
    renderInput(<SearchInput placeholder="Search members" debounceDelay={500} onSearch={onSearch} />);
    expect(onSearch).toHaveBeenLastCalledWith("");

    fireEvent.change(screen.getByRole("textbox", { name: "Search members" }), { target: { value: "ann" } });
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(onSearch).not.toHaveBeenCalledWith("ann");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onSearch).toHaveBeenLastCalledWith("ann");
  });

  it("keeps its own value while typing", () => {
    renderInput(<SearchInput onSearch={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "Search" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "design" } });
    expect(input.value).toBe("design");
  });

  it("names the field from ariaLabel, then the placeholder, then Search", () => {
    renderInput(
      <>
        <SearchInput ariaLabel="Search groups" placeholder="Find" onSearch={vi.fn()} />
        <SearchInput placeholder="Search attachments..." onSearch={vi.fn()} />
        <SearchInput onSearch={vi.fn()} />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Search groups" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Search attachments..." })).toBeTruthy();
    const fallback = screen.getByRole("textbox", { name: "Search" });
    expect(fallback.getAttribute("placeholder")).toBe("Search...");
  });

  it("renders the shared search field", () => {
    renderInput(<SearchInput onSearch={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "Search" });
    expect(input.classList).toContain(fieldClasses.input);
    expect(input.closest(".mantine-Input-wrapper")?.getAttribute("data-variant")).toBe("default");
    expect(document.querySelectorAll(".tabler-icon-search")).toHaveLength(1);
  });
});
