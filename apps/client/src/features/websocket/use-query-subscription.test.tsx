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

it("clears cached analytics and recent pages on access changes and reconnects", () => {
  const store = createStore();
  const socket = mitt<{ message: WebSocketEvent; connect: void }>();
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

  const key = ["analytics", "workspace-pages", { days: 90 }];
  const recent = ["recently-viewed-pages"];
  for (const refresh of [
    () => socket.emit("message", { operation: "accessChanged" }),
    () => socket.emit("connect"),
  ]) {
    client.setQueryData(key, { items: ["restricted"] });
    client.setQueryData(recent, [{ title: "restricted" }]);
    act(refresh);
    expect(client.getQueryData(key)).toBeUndefined();
    expect(client.getQueryData(recent)).toBeUndefined();
  }

  unmount();
  client.clear();
});
