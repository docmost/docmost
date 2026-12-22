import { markdownToHtml } from "@docmost/editor-ext";
import { describe, expect, it } from "vitest";

const convert = (markdown: string) => {
  const page = document.createElement("div");
  page.innerHTML = markdownToHtml(markdown) as string;
  return page;
};

const footnotes = (count: number) => {
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  return [
    ...numbers.map((n) => `Text[^${n}].\n`),
    ...numbers.map((n) => `[^${n}]: Note ${n}`),
  ].join("\n");
};

describe("markdownToHtml", () => {
  it.each([
    ["paragraphs", "Some text.\n\n".repeat(50_000)],
    ["headings without blank lines", "# Title\nSome text.\n".repeat(40_000)],
    ["code blocks without blank lines", "Text\n```\nx\n```\n".repeat(40_000)],
    ["lines in one paragraph", "Some text.\n".repeat(100_000)],
    ["prices in one paragraph", "**Chairs** cost $120. ".repeat(1_500)],
    ["footnotes", footnotes(15_000)],
  ])("converts many %s quickly", (_, markdown) => {
    const start = performance.now();
    markdownToHtml(markdown);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each(["Text", "Text\n\nText", "# Title\nText", "```\ncode\n```\nText"])(
    "finds a callout, formula and footnote right below %j",
    (text) => {
      const page = convert(
        `${text}[^1]\n:::info\nNote\n:::\n${text}\n$$\nx+1\n$$\n${text}\n[^1]: Source`,
      );
      expect(page.querySelector('[data-type="callout"]').textContent).toBe(
        "Note\n",
      );
      expect(page.querySelector('[data-type="mathBlock"]').textContent).toBe(
        "x+1\n",
      );
      expect(page.querySelector(".footnotes").textContent.trim()).toBe(
        "Source",
      );
    },
  );

  it("keeps the paragraphs of a footnote together", () => {
    const page = convert(
      "Text[^1]\n\n[^1]: First\n  line\n\n    Second\n\nAfter",
    );
    const notes = [...page.querySelectorAll(".footnotes p")];
    expect(notes.map((note) => note.innerHTML)).toEqual([
      "First<br>line",
      "Second",
    ]);
    expect(page.querySelector(":scope > p:nth-of-type(2)").textContent).toBe(
      "After",
    );
  });

  it.each([
    "a * b $x$",
    "a _ b $x$",
    "a ~ b $x$",
    "a ` b $x$",
    "a ! b $x$",
    "a [ b $x$",
    "a < b $x$",
    "a \\ b $x$",
    "**Bold** and $x$",
    "It costs $5\nor $x$",
    "It costs 5$ or $x$",
    "a$ b$ $x$",
    "a\u2028b $x$",
    "It costs $5\u2028or $x$",
  ])("finds the formula in %j", (markdown) => {
    const formulas = convert(markdown).querySelectorAll(
      '[data-type="mathInline"]',
    );
    expect([...formulas].map((formula) => formula.textContent)).toEqual([
      "x\n",
    ]);
  });

  it.each(["It costs $5 or $6", "It costs $ 5$", "It costs5$ or 6$"])(
    "finds no formula in %j",
    (markdown) => {
      expect(
        convert(markdown).querySelector('[data-type="mathInline"]'),
      ).toBeNull();
    },
  );
});
