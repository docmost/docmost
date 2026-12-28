import { generateHTML } from "@tiptap/core";
import { Document } from "@tiptap/extension-document";
import { Text } from "@tiptap/extension-text";
import { Youtube } from "@docmost/editor-ext";
import { describe, expect, it } from "vitest";

const extensions = [
  Document,
  Text,
  Youtube.configure({ controls: true, nocookie: true }),
];

const render = (src: string | null) => {
  const html = generateHTML(
    { type: "doc", content: [{ type: "youtube", attrs: { src } }] },
    extensions,
  );
  return new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector("iframe")
    .getAttribute("src");
};

describe("YouTube node", () => {
  it("embeds a watch link", () => {
    expect(render("https://www.youtube.com/watch?v=aBcDeFgHiJk")).toBe(
      "https://www.youtube-nocookie.com/embed/aBcDeFgHiJk?rel=1",
    );
  });

  it("renders a long address quickly and without a player", () => {
    const start = performance.now();
    expect(render(`https://youtu.be/${"a".repeat(100_000)} x`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(500);
  });
});
