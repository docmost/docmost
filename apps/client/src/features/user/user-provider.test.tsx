import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import { MemoryRouter } from "react-router-dom";
import { io } from "socket.io-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getMyInfo } from "@/features/user/services/user-service";
import { UserProvider } from "./user-provider";

const socket = vi.hoisted(() => ({ on: vi.fn(), disconnect: vi.fn() }));
vi.mock("socket.io-client", () => ({ io: vi.fn(() => socket) }));
vi.mock("@/features/user/services/user-service", () => ({ getMyInfo: vi.fn() }));
vi.mock("@/features/auth/queries/auth-query.tsx", () => ({ useCollabToken: vi.fn() }));
vi.mock("@/ee/entitlement/use-entitlements", () => ({ useEntitlements: () => ({}) }));
vi.mock("@/features/user/hooks/use-sync-user-timezone", () => ({
  useSyncUserTimezone: vi.fn(),
}));
vi.mock("@/features/websocket/use-query-subscription.ts", () => ({
  useQuerySubscription: vi.fn(),
}));
vi.mock("@/features/websocket/use-tree-socket.ts", () => ({ useTreeSocket: vi.fn() }));
vi.mock("@/features/notification/hooks/use-notification-socket.ts", () => ({
  useNotificationSocket: vi.fn(),
}));
vi.mock("@/components/ui/error-404.tsx", () => ({ Error404: () => "Not found" }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { changeLanguage: vi.fn() } }),
}));

const session = {
  user: { id: "user", workspaceId: "workspace", locale: "en-US" },
  workspace: { id: "workspace" },
};
const networkError = () => new AxiosError("Network Error", AxiosError.ERR_NETWORK);
const responseError = (status: number) =>
  new AxiosError("Request failed", undefined, undefined, undefined, {
    status,
    data: {},
    statusText: "",
    headers: {},
    config: {} as never,
  });

let client: QueryClient;

function renderProvider() {
  render(
    <MantineProvider env="test">
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <UserProvider pending="Loading">Open page</UserProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

async function refetchSession() {
  await act(async () => {
    await client.refetchQueries({ queryKey: ["currentUser"] });
    // query updates reach React on the next timer
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  vi.mocked(getMyInfo).mockResolvedValue(session as never);
});

afterEach(() => {
  cleanup();
  client.clear();
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["the network drops", networkError()],
  ["the server fails", responseError(502)],
])("keeps the open view and socket when %s during a refetch", async (_label, error) => {
  renderProvider();
  await screen.findByText("Open page");

  vi.mocked(getMyInfo).mockRejectedValue(error);
  await refetchSession();

  expect(client.getQueryState(["currentUser"])?.status).toBe("error");
  expect(screen.getByText("Open page")).toBeTruthy();
  expect(socket.disconnect).not.toHaveBeenCalled();
  expect(io).toHaveBeenCalledOnce();
});

it.each([
  [401, "Loading"],
  [403, "Something went wrong"],
  [404, "Not found"],
])("still replaces the view when a refetch returns %s", async (status, text) => {
  renderProvider();
  await screen.findByText("Open page");

  vi.mocked(getMyInfo).mockRejectedValue(responseError(status));
  await refetchSession();

  await waitFor(() => expect(screen.queryByText("Open page")).toBeNull());
  expect(screen.getByText(text)).toBeTruthy();
  expect(socket.disconnect).toHaveBeenCalledOnce();
});

it("offers a retry when the session never loaded", async () => {
  vi.mocked(getMyInfo).mockRejectedValue(responseError(500));
  renderProvider();
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  expect(io).not.toHaveBeenCalled();
});

it("recovers by itself from a short network drop", async () => {
  vi.mocked(getMyInfo)
    .mockRejectedValueOnce(networkError())
    .mockRejectedValueOnce(networkError());
  renderProvider();
  expect(await screen.findByText("Open page")).toBeTruthy();
  expect(getMyInfo).toHaveBeenCalledTimes(3);
});
