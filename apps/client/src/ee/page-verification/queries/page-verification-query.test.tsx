import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import api from "@/lib/api-client";
import {
  usePageVerificationChangesQuery,
  useReviewConfirmation,
} from "./page-verification-query";

vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));

it("binds confirmation to the visible review, clearing it when a new version or reviewer takes over", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const store = createStore();
  const user = (id: string) => ({ user: { id } }) as ICurrentUser;
  store.set(currentUserAtom, user("alice"));
  store.set(entitlementAtom, {
    tier: "enterprise",
    cloud: false,
    features: [Feature.PAGE_PROPERTIES],
  });
  let revision = "one";
  vi.mocked(api.post).mockImplementation(async () => ({
    data: { reviewRevision: revision },
  }));
  const { result, rerender, unmount } = renderHook(
    ({ opened }) => {
      usePageVerificationChangesQuery("page", opened);
      return useReviewConfirmation("page", true);
    },
    {
      initialProps: { opened: false },
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
      ),
    },
  );
  await waitFor(() => expect(result.current.reviewRevision).toBe("one"));
  act(() => result.current.setConfirmed(true));
  expect(result.current.confirmed).toBe(true);
  revision = "two";
  rerender({ opened: true });
  await waitFor(() => expect(result.current.reviewRevision).toBe("two"));
  expect(result.current.confirmed).toBe(false);
  expect(api.post).toHaveBeenCalledWith(
    "/pages/properties/verification-changes",
    { pageId: "page" },
  );
  rerender({ opened: false });
  act(() => result.current.setConfirmed(true));
  expect(result.current.confirmed).toBe(true);
  act(() => store.set(currentUserAtom, user("bob")));
  await waitFor(() => expect(result.current.reviewRevision).toBe("two"));
  expect(result.current.confirmed).toBe(false);
  unmount();
  client.clear();
});

it("never seeds an approval from a document-only comparison", async () => {
  const client = new QueryClient();
  const store = createStore();
  store.set(currentUserAtom, { user: { id: "alice" } } as ICurrentUser);
  store.set(entitlementAtom, {
    tier: "enterprise",
    cloud: false,
    features: [],
  });
  const key = ["page-verification-revision", "page", "alice"];
  client.setQueryData(key, "full-review");
  // A server running the previous contract may still send a document-only hash.
  vi.mocked(api.post).mockResolvedValueOnce({
    data: { reviewRevision: "document" },
  });
  const { result, unmount } = renderHook(
    () => usePageVerificationChangesQuery("page", true),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
      ),
    },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(api.post).toHaveBeenLastCalledWith("/pages/verification-changes", {
    pageId: "page",
  });
  expect(client.getQueryData(key)).toBe("full-review");
  unmount();
  client.clear();
});
