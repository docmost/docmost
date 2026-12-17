import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { usePrintColorScheme } from "./use-print-color-scheme";

const scheme = () => document.documentElement.getAttribute("data-mantine-color-scheme");
const setScheme = (value: string) => document.documentElement.setAttribute("data-mantine-color-scheme", value);
const print = (event: "beforeprint" | "afterprint") => window.dispatchEvent(new Event(event));

afterEach(() => {
  document.documentElement.removeAttribute("data-mantine-color-scheme");
});

describe("usePrintColorScheme", () => {
  it("prints a dark page in light and brings dark back afterwards", () => {
    setScheme("dark");
    renderHook(() => usePrintColorScheme());

    print("beforeprint");
    expect(scheme()).toBe("light");

    print("afterprint");
    expect(scheme()).toBe("dark");
  });

  it("leaves a light page as it is", () => {
    setScheme("light");
    renderHook(() => usePrintColorScheme());

    print("beforeprint");
    print("afterprint");
    expect(scheme()).toBe("light");
  });

  it("brings dark back when it unmounts during printing", () => {
    setScheme("dark");
    const { unmount } = renderHook(() => usePrintColorScheme());

    print("beforeprint");
    unmount();
    expect(scheme()).toBe("dark");
  });
});
