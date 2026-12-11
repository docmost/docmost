import { describe, expect, it } from "vitest";
import { areaPath, monotonePath, roundedTopBar } from "./chart-geometry";

function controlYs(path: string): number[] {
  return [...path.matchAll(/C([^C]+)/g)].flatMap((match) => {
    const numbers = match[1].split(/[ ,]/).map(Number);
    return [numbers[1], numbers[3]];
  });
}

describe("monotonePath", () => {
  it("never pulls the curve outside the data range", () => {
    const points: [number, number][] = [
      [0, 100],
      [10, 20],
      [20, 20],
      [30, 90],
      [40, 100],
    ];
    const ys = controlYs(monotonePath(points));

    expect(Math.min(...ys)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });

  it("draws a straight line for two points", () => {
    expect(
      monotonePath([
        [0, 5],
        [10, 15],
      ]),
    ).toBe("M0,5L10,15");
  });
});

describe("areaPath", () => {
  it("closes the shape on the baseline", () => {
    const path = areaPath(
      [
        [0, 10],
        [10, 20],
      ],
      50,
    );
    expect(path.endsWith("L10,50L0,50Z")).toBe(true);
  });
});

describe("roundedTopBar", () => {
  it("draws nothing for an empty value", () => {
    expect(roundedTopBar(0, 50, 10, 50)).toBe("");
  });

  it("limits the corner radius on short bars", () => {
    expect(roundedTopBar(0, 48, 10, 50)).toContain("Q0,48 2,48");
  });
});
