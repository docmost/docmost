import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  deleteAttachment,
  getPageAttachments,
} from "../services/attachment-service";
import type { IPageAttachment } from "../types/attachment.types";
import type { IPagination } from "@/lib/types";
import {
  useDeleteAttachmentMutation,
  usePageAttachmentsQuery,
} from "./attachment-query";

vi.mock("../services/attachment-service", () => ({
  deleteAttachment: vi.fn(),
  getPageAttachments: vi.fn(),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const client = new QueryClient({
  defaultOptions: { queries: { refetchOnMount: false, retry: false } },
});

function page(...ids: string[]): IPagination<IPageAttachment> {
  return {
    items: ids.map((id) => ({ id }) as IPageAttachment),
    meta: {
      limit: 25,
      hasNextPage: false,
      hasPrevPage: false,
      nextCursor: null,
      prevCursor: null,
    },
  };
}

function renderAttachments() {
  return renderHook(
    (search: string) => ({
      list: usePageAttachmentsQuery("page", search),
      remove: useDeleteAttachmentMutation("page"),
    }),
    {
      initialProps: "",
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

afterEach(() => {
  cleanup();
  client.clear();
  vi.resetAllMocks();
});

it("replaces the deleted revision with the previous one, then removes the final revision", async () => {
  vi.mocked(getPageAttachments)
    .mockResolvedValueOnce(page("v2"))
    .mockResolvedValueOnce(page("v1"))
    .mockResolvedValueOnce(page());
  const { result } = renderAttachments();
  await waitFor(() =>
    expect(result.current.list.data?.pages).toEqual([page("v2")]),
  );

  await act(() => result.current.remove.mutateAsync("v2"));
  await waitFor(() =>
    expect(result.current.list.data?.pages).toEqual([page("v1")]),
  );

  await act(() => result.current.remove.mutateAsync("v1"));
  await waitFor(() =>
    expect(result.current.list.data?.pages).toEqual([page()]),
  );
  expect(vi.mocked(deleteAttachment).mock.calls).toEqual([["v2"], ["v1"]]);
});

it("refreshes a search started before deletion and a cached search reopened afterward", async () => {
  const oldResult = page("v2");
  const newResult = page("v1");
  let resolveSearch: (result: IPagination<IPageAttachment>) => void;
  vi.mocked(getPageAttachments)
    .mockResolvedValueOnce(oldResult)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSearch = resolve;
        }),
    )
    .mockResolvedValue(newResult);
  const { result, rerender } = renderAttachments();
  await waitFor(() =>
    expect(result.current.list.data?.pages).toEqual([oldResult]),
  );
  rerender("diagram");
  await waitFor(() => expect(result.current.list.isPlaceholderData).toBe(true));

  client.setQueryData(["page-attachments", "page", "previous name"], {
    pages: [page()],
    pageParams: [undefined],
  });
  let deleting: Promise<void>;
  act(() => {
    deleting = result.current.remove.mutateAsync("v2");
  });
  await waitFor(() => expect(getPageAttachments).toHaveBeenCalledTimes(3));
  await act(async () => {
    resolveSearch(oldResult);
    await deleting;
  });
  await waitFor(() =>
    expect(result.current.list.data?.pages).toEqual([newResult]),
  );

  rerender("previous name");
  await waitFor(() =>
    expect(result.current.list.isPlaceholderData).toBe(false),
  );
  expect(result.current.list.data?.pages).toEqual([newResult]);
});
