import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PrintLabel } from "./print-label";

afterEach(cleanup);

it("links the line to a web address", () => {
  const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  render(<PrintLabel label={`YouTube: ${url}`} href={url} />);
  const link = screen.getByRole("link", { name: `YouTube: ${url}` });
  expect(link.getAttribute("href")).toBe(url);
});

it.each(["javascript:alert(1)", "data:text/html,hi", "/api/files/abc/doc.pdf"])(
  "prints plain text for %s",
  (href) => {
    render(<PrintLabel label="Iframe: x" href={href} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(
      screen.getByText("Iframe: x").classList.contains("print-only"),
    ).toBe(true);
  },
);

it("prints plain text without an address", () => {
  render(<PrintLabel label="Video: Team demo.mp4" />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(
    screen.getByText("Video: Team demo.mp4").classList.contains("print-only"),
  ).toBe(true);
});
