import { describe, expect, it, vi } from "vitest";
import {
  csvFilename,
  niceTicks,
  percentChange,
  ratio,
  toCsv,
} from "./analytics-format";

vi.mock("@/i18n.ts", () => ({
  default: { language: "en-US", t: (key: string) => key },
}));

describe("niceTicks", () => {
  it("rounds the axis to clean steps that cover the maximum", () => {
    expect(niceTicks(230)).toEqual([0, 100, 200, 300]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
  });

  it("keeps a usable axis when there is no data", () => {
    expect(niceTicks(0)).toEqual([0, 1]);
  });
});

describe("percentChange", () => {
  it("compares against the previous period", () => {
    expect(percentChange(150, 100)).toBe(0.5);
    expect(percentChange(50, 100)).toBe(-0.5);
  });

  it("has no ratio when the previous period was empty", () => {
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(5, null)).toBeNull();
  });
});

describe("ratio", () => {
  it("caps at one and handles an empty whole", () => {
    expect(ratio(3, 4)).toBe(0.75);
    expect(ratio(5, 4)).toBe(1);
    expect(ratio(3, 0)).toBe(0);
  });
});

it("names all-time exports without an artificial start date", () => {
  expect(
    csvFilename("pages", {
      days: "all",
      timezone: "UTC",
      interval: "week",
      from: "1970-01-01T00:00:00Z",
      to: "2026-12-27T00:00:00Z",
      previousFrom: null,
      previousTo: null,
    }),
  ).toBe("pages-all-time-2026-12-27.csv");
});

describe("toCsv", () => {
  it("quotes separators and neutralizes spreadsheet formulas", () => {
    const csv = toCsv(
      [
        { title: 'Plans, "Q4"', views: 12 },
        { title: "=HYPERLINK(1)", views: 3 },
        { title: "Line\nbreak", views: 0 },
      ],
      [
        { header: "Page", value: (row) => row.title },
        { header: "Views", value: (row) => row.views },
      ],
    );

    expect(csv.split("\r\n")).toEqual([
      "Page,Views",
      '"Plans, ""Q4""",12',
      "'=HYPERLINK(1),3",
      '"Line\nbreak",0',
    ]);
  });
});
