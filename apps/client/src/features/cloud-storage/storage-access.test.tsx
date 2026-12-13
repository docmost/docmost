import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import * as service from "@/features/integration/services/integration-service";
import { useStorageAccess } from "./storage-access";
vi.mock("@/features/integration/services/integration-service", () => ({
  getInstalledIntegrations: vi.fn(),
  getMyConnections: vi.fn(),
}));
afterEach(() => {
  cleanup();
  history.replaceState({}, "", "/");
  localStorage.clear();
  vi.clearAllMocks();
});
function setup() {
  const store = createStore();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const viewer = (id: string) =>
    store.set(currentUserAtom, { user: { id }, workspace: { id: "workspace" } } as any);
  viewer("user-1");
  store.set(entitlementAtom, { features: [Feature.INTEGRATIONS_ADVANCED] } as any);
  vi.mocked(service.getInstalledIntegrations).mockResolvedValue([
    { id: "install", type: "box", workspaceId: "workspace" },
  ] as any);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[window.location.pathname]}>
      <Provider store={store}>
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      </Provider>
    </MemoryRouter>
  );
  const hook = renderHook(() => useStorageAccess("box"), { wrapper });
  return { ...hook, viewer, qc };
}
it("changes the cache identity after reconnecting the same integration", async () => {
  const connection = {
    integrationId: "install",
    type: "box",
    connectedAt: "original",
    updatedAt: "before",
    invalidatedAt: null,
  };
  vi.mocked(service.getMyConnections).mockResolvedValue([connection] as any);
  const { result, qc } = setup();
  await waitFor(() => expect(result.current.state).toBe("ready"));
  const original = result.current;
  act(() => {
    qc.setQueryData(["my-connections", "workspace", "user-1"], [{ ...connection, updatedAt: "after" }]);
  });
  await waitFor(() => expect(result.current).not.toEqual(original));
  expect(result.current.state).toBe("ready");
});
it.each([
  "/share/example",
  "/SHARE/example/p/page",
  "/%73hare/example/p/page",
  "/d%6Fcs/space/page",
  "/FoRMs/public",
])("skips signed-in private discovery on public route %s", (route) => {
  history.pushState({}, "", route);
  const { result } = setup();
  expect(result.current.state).toBe("static");
  expect(service.getMyConnections).not.toHaveBeenCalled();
  expect(service.getInstalledIntegrations).not.toHaveBeenCalled();
});
it("drops the previous connection immediately on account switch and reports a disconnected viewer", async () => {
  vi.mocked(service.getMyConnections)
    .mockResolvedValueOnce([
      {
        integrationId: "install",
        type: "box",
        providerUserId: "account-a",
        connectedAt: "when",
        invalidatedAt: null,
      },
    ] as any)
    .mockResolvedValueOnce([]);
  const { result, viewer } = setup();
  await waitFor(() => expect(result.current.state).toBe("ready"));
  act(() => viewer("user-2"));
  expect(result.current.state).not.toBe("ready");
  await waitFor(() => expect(result.current.state).toBe("needs_connection"));
});
