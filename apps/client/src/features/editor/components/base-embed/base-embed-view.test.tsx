import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BaseEmbedView } from "./base-embed-view";
import { useBaseQuery } from "@/ee/base/queries/base-query";

vi.mock("@/ee/base/queries/base-query", () => ({ useBaseQuery: vi.fn() }));
vi.mock("@/features/page/queries/page-query", () => ({ usePageQuery: () => ({}) }));
vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => true }));
vi.mock("@/hooks/use-clipboard", () => ({ useClipboard: () => ({}) }));
vi.mock("@/ee/base/components/base-view", () => ({
  BaseView: ({initialViewId}: {initialViewId: string}) => <div data-testid="native-view">{initialViewId}</div>,
}));
vi.mock("@tiptap/react", () => ({
  NodeViewWrapper: ({children}: {children: React.ReactNode}) => <div>{children}</div>,
  useEditorState: () => false,
}));
vi.mock("@docmost/editor-ext", async importOriginal => ({
  ...await importOriginal<typeof import("@docmost/editor-ext")>(),
  pinOffsetWatcher: { acquire: () => {}, release: () => {} },
}));

it("replaces a persisted linked embed with its original link after filter loss or view removal", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const href = "https://www.notion.so/" + "1".repeat(32) + "?v=" + "2".repeat(32);
  const attrs = {pageId:"source",viewId:"selected",sourceViewUrl:href,sourceViewTitle:"Open tasks",requireViewFilter:true};
  const props = {node:{attrs},editor:{},deleteNode:vi.fn()} as any;
  const select = (views: object[]) => vi.mocked(useBaseQuery).mockReturnValue({data:{views}} as any);
  try {
    const other = {id:"default",config:{}};
    select([other,{id:"selected",config:{filter:{op:"and",children:[{propertyId:"done",op:"is",value:false}]}}}]);
    const host = render(<BaseEmbedView {...props}/>);
    expect(screen.getByTestId("native-view").textContent).toBe("selected");
    for (const views of [[other,{id:"selected",config:{}}], [other]]) {
      select(views);
      host.rerender(<BaseEmbedView {...props}/>);
      expect(screen.queryByTestId("native-view")).toBeNull();
      expect(screen.getByRole("link",{name:"Open tasks"}).getAttribute("href")).toBe(href);
    }
  } finally { vi.unstubAllGlobals(); }
});
