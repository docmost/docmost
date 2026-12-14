import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type ReadonlyPageEditor from "@/features/editor/readonly-page-editor";
import PdfRenderPage from "./pdf-render-page";

const { searchWhenEditorRenders } = vi.hoisted(() => ({
  searchWhenEditorRenders: [] as string[],
}));

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));

vi.mock("@/features/editor/readonly-page-editor", () => ({
  default: ({
    title,
    byline,
    htmlBlocks,
  }: ComponentProps<typeof ReadonlyPageEditor>) => {
    searchWhenEditorRenders.push(window.location.search);
    return (
      <>
        <h1>{title}</h1>
        {byline}
        <div>{htmlBlocks?.["block-1"]}</div>
      </>
    );
  },
}));

const renderData = {
  pageId: "page-1",
  title: "Opening hours",
  content: { type: "doc", content: [] },
  htmlBlocks: { "block-1": "<p>Mon to Fri</p>" },
  properties: [
    {
      id: "office",
      type: "text",
      name: "Office",
      typeOptions: {},
      value: "London",
    },
  ],
};

const fetchMock = vi.fn();

beforeEach(() => {
  searchWhenEditorRenders.length = 0;
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: renderData }),
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("PdfRenderPage", () => {
  it("renders with the token read at mount after taking it out of the address bar", async () => {
    window.history.replaceState(null, "", "/pdf-render/page-1?token=abc");

    render(
      <MantineProvider env="test">
        <BrowserRouter>
          <Routes>
            <Route path="/pdf-render/:pageId" element={<PdfRenderPage />} />
          </Routes>
        </BrowserRouter>
      </MantineProvider>,
    );

    await screen.findByRole("heading", { name: "Opening hours" });
    expect(screen.getByText("Office")).toBeTruthy();
    expect(screen.getByText("London")).toBeTruthy();
    expect(screen.getByText(renderData.htmlBlocks["block-1"])).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/pdf-export/render");
    expect(JSON.parse(init.body)).toEqual({ pageId: "page-1", token: "abc" });
    expect([...new Set(searchWhenEditorRenders)]).toEqual([""]);
    expect(window.location.pathname).toBe("/pdf-render/page-1");
    expect(window.location.search).toBe("");
  });
});
