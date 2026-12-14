import { DEFAULT_THEME, rem } from "@mantine/core";
import { docmostHeadings, titleLetterSpacing } from "./Title";

describe("docmostHeadings", () => {
  it("maps h2 and h3 to the page title and h4 to h6 to the section title", () => {
    for (const h of ["h2", "h3"] as const) {
      expect(docmostHeadings.sizes[h]).toEqual({ fontSize: rem(20), lineHeight: "1.3" });
    }
    for (const h of ["h4", "h5", "h6"] as const) {
      expect(docmostHeadings.sizes[h]).toEqual({ fontSize: rem(15), lineHeight: "1.35" });
    }
    expect(docmostHeadings.fontWeight).toBe("600");
  });

  it("keeps h1 at Mantine's size, line height and weight", () => {
    expect(docmostHeadings.sizes.h1).toEqual({
      fontSize: DEFAULT_THEME.headings.sizes.h1.fontSize,
      lineHeight: DEFAULT_THEME.headings.sizes.h1.lineHeight,
      fontWeight: "700",
    });
  });

  it("puts Inter in front of today's system stack", () => {
    expect(docmostHeadings.fontFamily).toBe(`"Inter Variable", ${DEFAULT_THEME.fontFamily}`);
  });
});

describe("titleLetterSpacing", () => {
  it("follows the heading size, falling back to the order", () => {
    expect(titleLetterSpacing({ order: 2 })).toBe("-0.015em");
    expect(titleLetterSpacing({ order: 1, size: "h3" })).toBe("-0.015em");
    expect(titleLetterSpacing({ order: 4 })).toBe("-0.01em");
    expect(titleLetterSpacing({ order: 2, size: "h6" })).toBe("-0.01em");
  });

  it("adds none to h1, custom sizes and an fz override", () => {
    expect(titleLetterSpacing({})).toBeUndefined();
    expect(titleLetterSpacing({ order: 1 })).toBeUndefined();
    expect(titleLetterSpacing({ order: 3, size: "h1" })).toBeUndefined();
    expect(titleLetterSpacing({ order: 1, size: "2.5rem" })).toBeUndefined();
    expect(titleLetterSpacing({ order: 2, fz: "sm" })).toBeUndefined();
  });
});
