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
    ["blank lines in an open callout", `:::info${"\n".repeat(200_000)}Note`],
    ["callouts without blank lines", ":::info\nNote\n:::\n".repeat(10_000)],
    ["callout openings", ":::info\n".repeat(15_000)],
    ["dollar signs", "$$$".repeat(8_000)],
    ["formulas on one line", "$$x$$ and ".repeat(12_000)],
    ["spaces on one line", `Some${" ".repeat(100_000)}text.`],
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
        "x+1",
      );
      expect(page.querySelector(".footnotes").textContent.trim()).toBe(
        "Source",
      );
    },
  );

  it.each([
    [":::info\nNote\n:::", "info", "Note"],
    [":::warning Note :::", "warning", "Note"],
    [":::custom\nNote\n:::", "info", "Note"],
    [":::danger\n\n\nNote\n\n:::", "danger", "Note"],
    [":::info\n\n:::", "info", ""],
  ])("reads the callout in %j", (markdown, type, text) => {
    const page = convert(`${markdown}\n\nAfter\n\n:::success\nLast\n:::`);
    const callouts = [...page.querySelectorAll('[data-type="callout"]')];
    expect(
      callouts.map((callout) => [
        callout.getAttribute("data-callout-type"),
        callout.textContent.trim(),
      ]),
    ).toEqual([
      [type, text],
      ["success", "Last"],
    ]);
    expect(page.children[1].outerHTML).toBe("<p>After</p>");
  });

  it.each([":::info\nNote", ":::info", "::: info\nNote\n:::"])(
    "finds no callout in %j",
    (markdown) => {
      const page = convert(markdown);
      expect(page.querySelector('[data-type="callout"]')).toBeNull();
      expect(page.textContent).toContain("info");
    },
  );

  it.each(["It costs $$$ here", "Text ::: and text", "Text :::info text"])(
    "keeps %j on one line",
    (markdown) => {
      expect(markdownToHtml(markdown)).toBe(`<p>${markdown}</p>\n`);
    },
  );

  it.each(["---|---", "|---|---|", "   | :-: | -: |", ":--|--:"])(
    "reads a table with the divider %j",
    (divider) => {
      const page = convert(`A | B\n${divider}\n1 | 2`);
      expect(page.querySelectorAll("th, td")).toHaveLength(4);
    },
  );

  it("keeps formulas in the cells of a table", () => {
    const page = convert("| A | $$x$$ |\n| --- | --- |\n| $$y$$ | B |");
    expect(page.querySelectorAll("th, td")).toHaveLength(4);
  });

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
    "**5$** or **$x$**",
  ])("finds the formula in %j", (markdown) => {
    const formulas = convert(markdown).querySelectorAll(
      '[data-type="mathInline"]',
    );
    expect([...formulas].map((formula) => formula.textContent)).toEqual(["x"]);
  });

  it.each([
    "a<b>c",
    "x*y*z",
    "f_*",
    "f(",
    "1 &not 2",
    String.raw`\#A`,
    String.raw`\{1, 2\}`,
    String.raw`a &= \frac{1}{2} \\ b &= 3`,
  ])("keeps the formula %j as it is written", (formula) => {
    const page = convert(`Text $${formula}$\n\n$$\n${formula}\n$$`);
    const [inline, block] = page.querySelectorAll("[data-katex]");
    expect(inline.textContent).toBe(formula);
    expect(block.textContent).toBe(formula);
  });

  it.each([
    String.raw`\begin{aligned}
a &= b \\
c &= d
\end{aligned}`,
    String.raw`a = b \\
c = d`,
  ])("keeps the lines of the formula %j", (formula) => {
    expect(convert(`$$\n${formula}\n$$`).textContent).toBe(formula);
  });

  it.each([String.raw`a \\ b`, String.raw`foo\_bar`, String.raw`5\$ + \$x`])(
    "keeps the formula %j that a Markdown export marks as TeX",
    (formula) => {
      const page = convert(
        `Text $${formula}$<!-- tex --> after\n\n$$\n${formula}\n$$\n<!-- tex -->\n\nAfter`,
      );
      expect([...page.children].map((block) => block.textContent)).toEqual([
        `Text ${formula} after`,
        formula,
        "After",
      ]);
      expect(page.querySelectorAll("[data-katex]")).toHaveLength(2);
    },
  );

  it.each([
    "Text (FORMULA)",
    "文字FORMULA文字",
    "**Text FORMULA text**",
    "_Text FORMULA text_",
    "**FORMULA** and _FORMULA_",
  ])("keeps all of the formula in %j", (markdown) => {
    const formula = String.raw`\hat{x}_{1} + x_{2}^* = 5`;
    const formulas = convert(
      markdown.replaceAll("FORMULA", () => `$${formula}$`),
    ).querySelectorAll('[data-type="mathInline"]');
    expect(formulas.length).toBeGreaterThan(0);
    formulas.forEach((found) => expect(found.textContent).toBe(formula));
  });

  it.each([
    [String.raw`x\*y\*z\_1`, "x*y*z_1"],
    [String.raw`\\{1, 2\\}`, String.raw`\{1, 2\}`],
    [
      String.raw`a &= \\frac{1}{2} \\\\ b &= 3`,
      String.raw`a &= \frac{1}{2} \\ b &= 3`,
    ],
    ["a&lt;b&gt;c", "a<b>c"],
  ])("reads the formula %j of a Markdown export", (exported, formula) => {
    const page = convert(`Text $${exported}$\n\n$$\n${exported}\n$$`);
    const [inline, block] = page.querySelectorAll("[data-katex]");
    expect(inline.textContent).toBe(formula);
    expect(block.textContent).toBe(formula);
  });

  it.each([
    ["CO$_{2}$ and H$_{2}$O", "_{2}"],
    [String.raw`CO$\_{2}$ and H$\_{2}$O`, "_{2}"],
    [String.raw`Text $\alpha\$$ and $\alpha\$$`, String.raw`\alpha\$`],
  ])("reads both formulas in %j", (markdown, formula) => {
    const formulas = convert(markdown).querySelectorAll(
      '[data-type="mathInline"]',
    );
    expect([...formulas].map((found) => found.textContent)).toEqual([
      formula,
      formula,
    ]);
  });

  it.each([
    ["**5$** and **10$**", ["5$", "10$"]],
    ["**10$/month** or **100$/year**", ["10$/month", "100$/year"]],
    ["_US$_ 5 or _CA$_ 7", ["US$", "CA$"]],
    ["Set **$HOME** and **$PATH**", ["$HOME", "$PATH"]],
    ["Set _$HOME_ and _$PATH_", ["$HOME", "$PATH"]],
  ])("keeps the bold and italic text in %j", (markdown, texts) => {
    const page = convert(markdown);
    expect(
      [...page.querySelectorAll("strong, em")].map((mark) => mark.textContent),
    ).toEqual(texts);
    expect(page.querySelector("[data-katex]")).toBeNull();
  });

  it.each([
    "It costs $5 or $6",
    "It costs $ 5$",
    "It costs5$ or 6$",
    "It costs $$$",
    "Basic ($5) or Pro ($10)",
    "Set ($HOME) and ($PATH)",
    "价格（$）和成本（$）",
    "设置$HOME和$PATH",
  ])("finds no formula in %j", (markdown) => {
    expect(
      convert(markdown).querySelector('[data-type="mathInline"]'),
    ).toBeNull();
  });
});
