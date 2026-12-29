import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import mitt from "mitt";
import { MemoryRouter } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { afterEach, expect, it, vi } from "vitest";
import { queryClient } from "@/main";
import { socketAtom } from "./atoms/socket-atom";
import type { WebSocketEvent } from "./types";
import { useQuerySubscription } from "./use-query-subscription";

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));

function setup(connected = false) {
  const store = createStore();
  const socket = Object.assign(
    mitt<{ message: WebSocketEvent; connect: void }>(),
    {
      connected,
    },
  );
  store.set(socketAtom, socket as unknown as Socket);
  const client = new QueryClient();
  const { unmount } = renderHook(useQuerySubscription, {
    wrapper: ({ children }) => (
      <MemoryRouter>
        <Provider store={store}>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
      </MemoryRouter>
    ),
  });

  return { socket, client, unmount };
}

afterEach(() => {
  queryClient.clear();
  vi.useRealTimers();
});

const summary = ["analytics", "page-summary", "page-1"];

it("keeps the viewer count on first connect and clears it on reconnect", () => {
  const { socket, client, unmount } = setup();
  client.setQueryData(summary, { viewers: 1 });
  client.setQueryData(["page-properties", "page-1"], ["old"]);

  act(() => socket.emit("connect"));
  expect(client.getQueryData(summary)).toEqual({ viewers: 1 });
  expect(client.getQueryData(["page-properties", "page-1"])).toBeUndefined();

  act(() => socket.emit("connect"));
  expect(client.getQueryData(summary)).toBeUndefined();
  unmount();
  client.clear();
});

it("clears cached analytics and recent pages on access changes and reconnects", () => {
  const { socket, client, unmount } = setup(true);
  const key = ["analytics", "workspace-pages", { days: 90 }];
  const recent = ["recently-viewed-pages"];
  for (const refresh of [
    () => socket.emit("message", { operation: "accessChanged" }),
    () => socket.emit("connect"),
  ]) {
    client.setQueryData(key, { items: ["restricted"] });
    client.setQueryData(summary, { viewers: 1 });
    client.setQueryData(recent, [{ title: "restricted" }]);
    act(refresh);
    expect(client.getQueryData(key)).toBeUndefined();
    expect(client.getQueryData(summary)).toBeUndefined();
    expect(client.getQueryData(recent)).toBeUndefined();
  }

  unmount();
  client.clear();
});

function watch(queryKey: unknown[]) {
  const fetch = vi.fn(() => []);
  new QueryObserver(queryClient, {
    queryKey,
    queryFn: fetch,
    initialData: [],
    staleTime: Infinity,
  }).subscribe(() => {});
  return () => fetch.mock.calls.length;
}

it("updates the sidebar at once and limits refetches when many pages change", async () => {
  vi.useFakeTimers();
  const { socket, unmount } = setup();
  const sidebar = ["root-sidebar-pages", "team"];
  const pages = Array.from({ length: 20 }, (_, i) => ({ id: `page-${i}` }));
  queryClient.setQueryData(sidebar, { pages: [{ items: pages }] });
  const recent = watch(["recent-changes", "team"]);
  const favorites = watch(["favorite-ids", "page", "team"]);

  act(() => {
    for (const node of pages) {
      socket.emit("message", {
        operation: "deleteTreeNode",
        spaceId: "team",
        payload: { node },
      } as WebSocketEvent);
    }
  });
  expect(queryClient.getQueryData(sidebar)).toEqual({ pages: [{ items: [] }] });
  expect([recent(), favorites()]).toEqual([1, 1]);

  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect([recent(), favorites()]).toEqual([2, 2]);

  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect([recent(), favorites()]).toEqual([2, 2]);
  unmount();
});

it("refetches every space that changed since the last refetch", async () => {
  vi.useFakeTimers();
  const { socket, unmount } = setup();
  const team = watch(["recent-changes", "team"]);
  const sales = watch(["recent-changes", "sales"]);

  act(() => {
    for (const spaceId of ["team", "team", "sales"]) {
      socket.emit("message", {
        operation: "updateOne",
        spaceId,
        entity: ["pages"],
        id: "plan",
        payload: { title: "Plan" },
      } as WebSocketEvent);
    }
  });
  expect([team(), sales()]).toEqual([1, 0]);

  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect([team(), sales()]).toEqual([2, 1]);
  unmount();
});
