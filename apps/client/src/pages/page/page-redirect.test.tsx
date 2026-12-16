import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { BrowserRouter, Route, Routes, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { useBaseViewSelection } from "@/ee/base/hooks/use-base-view-selection";
import type { IBaseView } from "@/ee/base/types/base.types";
import PageRedirect from "./page-redirect";

vi.mock("@/features/page/queries/page-query", () => ({
  usePageQuery: () => ({ data: { title: "Delivery", slugId: "shortid", space: { slug: "team" } } }),
}));
vi.mock("./page-loading", () => ({ PageLoading: () => null }));

const views = [{ id: "table", name: "Table" }, { id: "board", name: "Board" }] as IBaseView[];

function Destination() {
  const { view } = useBaseViewSelection("base-page", views);
  const navigation = useNavigationType();
  return <div>{navigation} · {view.name}</div>;
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it("replaces a short page link while preserving the imported block anchor and selecting the linked Base view", async () => {
  window.history.replaceState(null, "", "/p/shortid?view=board&context=a%2Fb#block-17");
  const length = window.history.length;
  render(<Provider><BrowserRouter><Routes>
    <Route path="/p/:pageSlug" element={<PageRedirect />} />
    <Route path="/s/:space/p/:pageSlug" element={<Destination />} />
  </Routes></BrowserRouter></Provider>);
  expect(await screen.findByText("REPLACE · Board")).toBeTruthy();
  expect(window.location.pathname + window.location.search + window.location.hash)
    .toBe("/s/team/p/delivery-shortid?view=board&context=a%2Fb#block-17");
  expect(window.history.length).toBe(length);
});
