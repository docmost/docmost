import { docmostColors, docmostDarkColors, docmostDarkScale, docmostDarkStatusColors } from "./tokens";

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const luminance = (hex: string) => {
  const [r, g, b] = rgbOf(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const over = (rgba: string, baseHex: string) => {
  const [r, g, b, a] = rgba.match(/[\d.]+/g)!.map(Number);
  const base = rgbOf(baseHex);
  const mixed = [r, g, b].map((value, i) => Math.round(value * a + base[i] * (1 - a)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
};

const page = docmostDarkScale[7];
const raised = docmostDarkColors.panel;
const selected = docmostDarkScale[5];
const canvas = docmostDarkColors.canvas;
const d = docmostDarkColors;

const AA = 4.5;

describe("dark scheme contrast", () => {
  it.each([
    ["text", d.text],
    ["textSecondary", d.textSecondary],
    ["readonlyText", d.readonlyText],
    ["dark-1", docmostDarkScale[1]],
  ])("%s reads on page, raised and selected", (_name, color) => {
    for (const surface of [page, raised, selected]) expect(contrast(color, surface)).toBeGreaterThanOrEqual(AA);
  });

  it("textTertiary reads on page, raised, selected and canvas", () => {
    for (const surface of [page, raised, selected, canvas]) {
      expect(contrast(d.textTertiary, surface)).toBeGreaterThanOrEqual(AA);
    }
  });

  it("accentText reads on page, raised, selected and a hovered row", () => {
    for (const surface of [page, raised, selected, over(d.hoverGhost, raised)]) {
      expect(contrast(d.accentText, surface)).toBeGreaterThanOrEqual(AA);
    }
  });

  it("error reads on page, raised and the destructive hover tint", () => {
    for (const surface of [page, raised, over(d.destructiveHover, page), over(d.destructiveHover, raised)]) {
      expect(contrast(d.error, surface)).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each([
    ["accent", d.accent],
    ["accentHover", d.accentHover],
  ])("white text reads on %s", (_name, fill) => {
    expect(contrast("#ffffff", fill)).toBeGreaterThanOrEqual(AA);
  });

  it("the accent fill stands out from page and raised", () => {
    for (const surface of [page, raised]) expect(contrast(d.accent, surface)).toBeGreaterThanOrEqual(3);
  });

  it("readonlyText reads on readonlyBg", () => {
    expect(contrast(d.readonlyText, d.readonlyBg)).toBeGreaterThanOrEqual(AA);
  });

  it.each([
    ["hoverSecondary", d.hoverSecondary],
    ["surfaceSubtle", d.surfaceSubtle],
    ["readonlyBg", d.readonlyBg],
  ])("textSecondary reads on %s", (_name, surface) => {
    expect(contrast(d.textSecondary, surface)).toBeGreaterThanOrEqual(AA);
  });

  it.each(Object.entries(docmostDarkStatusColors))("status %s text reads on its tint over page, raised and a hovered row", (_name, { bg, text }) => {
    for (const surface of [page, raised, docmostDarkColors.hoverSecondary]) expect(contrast(text, over(bg, surface))).toBeGreaterThanOrEqual(AA);
  });

  it("the dark scale gets darker from shade 0 to 9", () => {
    for (let i = 0; i < docmostDarkScale.length - 1; i++) {
      expect(luminance(docmostDarkScale[i])).toBeGreaterThan(luminance(docmostDarkScale[i + 1]));
    }
  });

  it("keeps the light accent text equal to the accent", () => {
    expect(docmostColors.accentText).toBe(docmostColors.accent);
  });
});
