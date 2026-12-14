import { expect, it, vi } from "vitest";
import api from "@/lib/api-client";
import { getPageById } from "./page-service";

vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));

it("leaves property loading to the live panel for web page reads", async () => {
  const page = { id: "page" };
  vi.mocked(api.post).mockResolvedValueOnce({ data: page });
  expect(await getPageById({ pageId: page.id })).toEqual(page);
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/pages/info", {
    pageId: page.id,
    includeProperties: false,
  });
});
