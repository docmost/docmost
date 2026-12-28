import type { InfiniteData } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { queryClient } from "@/main";
import type { IPagination } from "@/lib/types";
import type { IPage } from "../types/page.types";
import { updateCacheOnMovePage } from "./page-query";

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));

afterEach(() => queryClient.clear());

const list = (...items: Partial<IPage>[]) => ({
  pages: [{ items, meta: {} }],
  pageParams: [undefined],
});
const subpage = (id: string) => ({
  id,
  spaceId: "team",
  parentPageId: "folder",
});

it.each([
  ["keeps the arrow of a folder that was never opened", undefined, true],
  ["keeps the arrow of a folder with other subpages", ["page", "other"], true],
  ["removes the arrow of a folder that is now empty", ["page"], false],
])("%s when a subpage moves out", (_name, subpages, hasChildren) => {
  const rootKey = ["root-sidebar-pages", "team"];
  queryClient.setQueryData(rootKey, list({ id: "folder", hasChildren: true }));
  if (subpages) {
    queryClient.setQueryData(
      ["sidebar-pages", { pageId: "folder", spaceId: "team" }],
      list(...subpages.map(subpage)),
    );
  }

  updateCacheOnMovePage("team", "page", "folder", null, {
    ...subpage("page"),
    parentPageId: null,
  });

  const root =
    queryClient.getQueryData<InfiniteData<IPagination<IPage>>>(rootKey);
  expect(root.pages[0].items[0]).toMatchObject({ id: "folder", hasChildren });
});
