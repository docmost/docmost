import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import mitt from "mitt";
import { MemoryRouter } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { expect, it, vi } from "vitest";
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
