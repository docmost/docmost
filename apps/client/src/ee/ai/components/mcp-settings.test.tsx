import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { notifications, Notifications } from "@mantine/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createInstance } from "i18next";
import { createStore, Provider } from "jotai";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import type { Entitlements } from "@/ee/entitlement/entitlement.types";
import { Feature } from "@/ee/features";
import {
  currentUserAtom,
  workspaceAtom,
} from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import api from "@/lib/api-client";
import translation from "../../../../public/locales/en-US/translation.json";
import McpSettings from "./mcp-settings";

const tools = [
  {
    group: "Pages",
    name: "get_page",
    description: "Get a page",
    defaultEnabled: true,
  },
  {
    group: "Pages",
    name: "create_page",
    description: "Create a page",
    defaultEnabled: true,
  },
  {
    group: "Spaces",
    name: "get_space",
    description: "Get a space",
    defaultEnabled: true,
  },
];

const i18n = createInstance();
beforeAll(async () => {
  await i18n.init({ lng: "en-US", resources: { "en-US": { translation } } });
});

afterEach(() => {
  cleanup();
  notifications.clean();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function renderSettings({
  mcp = true,
  mcpTools,
  entitlements = {
    cloud: false,
    tier: "enterprise",
    features: [Feature.MCP, Feature.MCP_CONTROLS],
  },
}: { mcp?: boolean; mcpTools?: string[]; entitlements?: Entitlements } = {}) {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const store = createStore();
  store.set(currentUserAtom, {
    user: { role: "admin" },
    workspace: { settings: { ai: { mcp, mcpTools } } },
  } as ICurrentUser);
  store.set(entitlementAtom, entitlements);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <I18nextProvider i18n={i18n}>
          <MantineProvider env="test">
            <ModalsProvider>
              <Notifications />
              <McpSettings />
            </ModalsProvider>
          </MantineProvider>
        </I18nextProvider>
      </QueryClientProvider>
    </Provider>,
  );
  return { store, client };
}

const checkbox = (name: string) =>
  screen.getByRole<HTMLInputElement>("checkbox", { name });
const clickButton = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

it("shows opt-in tools unchecked until an admin enables them", async () => {
  const catalog = tools.map((tool) => ({
    ...tool,
    defaultEnabled: tool.name !== "create_page",
  }));
  const mcpTools = tools.map((tool) => tool.name);
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ data: catalog })
    .mockResolvedValueOnce({
      data: { settings: { ai: { mcp: true, mcpTools } } },
    });
  renderSettings();
  await screen.findByText("2/3 tools");
  expect(checkbox("All tools").indeterminate).toBe(true);
  expect(checkbox("Pages").indeterminate).toBe(true);
  clickButton("Expand Pages");
  const optIn = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: "create_page",
  });
  expect(optIn.checked).toBe(false);
  fireEvent.click(optIn);
  clickButton("Save");
  clickButton("Confirm");
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
  );
  expect(post).toHaveBeenLastCalledWith("/workspace/update", {
    mcpToolChanges: { create_page: true },
  });
  expect(optIn.checked).toBe(true);
  expect(checkbox("All tools").checked).toBe(true);
});

it("discards edits to groups and individual tools", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: tools });
  renderSettings();
  const all = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: "All tools",
  });
  expect(all.checked).toBe(true);
  expect(screen.getByText("3/3 tools")).toBeTruthy();
  fireEvent.click(all);
  expect(checkbox("Pages").checked).toBe(false);
  fireEvent.click(checkbox("Pages"));
  expect(checkbox("Spaces").checked).toBe(false);
  clickButton("Expand Pages");
  const page = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: "get_page",
  });
  expect(page.checked).toBe(true);
  fireEvent.click(checkbox("create_page"));
  expect(checkbox("Pages").indeterminate).toBe(true);
  expect(all.indeterminate).toBe(true);
  expect(screen.getByText("1/3 tools")).toBeTruthy();
  expect(screen.getByText("1/2 tools")).toBeTruthy();
  clickButton("Discard");
  expect(all.checked).toBe(true);
  expect(checkbox("create_page").checked).toBe(true);
  expect(post.mock.calls).toEqual([["/mcp/tools"]]);
});

it("saves only changed tools on confirmation and uses the saved selection after discard", async () => {
  const mcpTools = ["get_page", "get_space"];
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ data: tools })
    .mockResolvedValueOnce({
      data: { settings: { ai: { mcp: true, mcpTools } } },
    });
  const { store, client } = renderSettings({ mcpTools: [] });
  const all = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: "All tools",
  });
  expect(all.checked).toBe(false);
  fireEvent.click(all);
  clickButton("Expand Pages");
  fireEvent.click(await screen.findByRole("checkbox", { name: "create_page" }));
  clickButton("Save");
  clickButton("Cancel");
  expect(post).toHaveBeenCalledTimes(1);
  clickButton("Save");
  clickButton("Confirm");
  await waitFor(() =>
    expect(store.get(workspaceAtom).settings.ai.mcpTools).toEqual(mcpTools),
  );
  expect(post).toHaveBeenLastCalledWith("/workspace/update", {
    mcpToolChanges: { get_page: true, get_space: true },
  });
  expect(client.getQueryData(["currentUser"])).toBeUndefined();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  fireEvent.click(all);
  expect(checkbox("create_page").checked).toBe(true);
  clickButton("Discard");
  expect(checkbox("create_page").checked).toBe(false);
});

it("keeps another admin's changes to untouched tools while editing", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ data: tools })
    .mockResolvedValueOnce({
      data: { settings: { ai: { mcp: true, mcpTools: ["create_page"] } } },
    });
  const { store } = renderSettings({ mcpTools: ["get_page", "get_space"] });
  await screen.findByRole("checkbox", { name: "Pages" });
  clickButton("Expand Pages");
  fireEvent.click(await screen.findByRole("checkbox", { name: "get_page" }));
  fireEvent.click(checkbox("create_page"));

  act(() => {
    store.set(workspaceAtom, {
      ...store.get(workspaceAtom),
      settings: { ai: { mcp: true, mcpTools: ["get_page"] } },
    });
  });
  expect(checkbox("Spaces").checked).toBe(false);
  expect(checkbox("get_page").checked).toBe(false);
  expect(checkbox("create_page").checked).toBe(true);
  clickButton("Save");
  clickButton("Confirm");
  await waitFor(() =>
    expect(post).toHaveBeenLastCalledWith("/workspace/update", {
      mcpToolChanges: { get_page: false, create_page: true },
    }),
  );
});

it("disables every tool in both the workspace and the cached current user", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ data: tools })
    .mockResolvedValueOnce({
      data: { settings: { ai: { mcp: true, mcpTools: [] } } },
    });
  const { store, client } = renderSettings();
  client.setQueryData(["currentUser"], store.get(currentUserAtom));
  fireEvent.click(await screen.findByRole("checkbox", { name: "All tools" }));
  clickButton("Save");
  clickButton("Confirm");
  await waitFor(() =>
    expect(store.get(workspaceAtom).settings.ai.mcpTools).toEqual([]),
  );
  expect(post).toHaveBeenLastCalledWith("/workspace/update", {
    mcpToolChanges: { get_page: false, create_page: false, get_space: false },
  });
  expect(client.getQueryData(["currentUser"])).toEqual(
    store.get(currentUserAtom),
  );
  expect(checkbox("All tools").checked).toBe(false);
});

it("keeps the latest tool selection when an OAuth save is still pending", async () => {
  let finishOAuth: () => void;
  const pending = new Promise<void>((resolve) => {
    finishOAuth = resolve;
  });
  const oauth = { mcp: true, enforceMcpOauth: true };
  const mcpTools = ["get_page", "create_page"];
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ data: tools })
    .mockImplementationOnce(async () => {
      await pending;
      return { data: { settings: { ai: oauth } } };
    })
    .mockResolvedValueOnce({
      data: { settings: { ai: { ...oauth, mcpTools } } },
    });
  const { store, client } = renderSettings();
  client.setQueryData(["currentUser"], store.get(currentUserAtom));

  fireEvent.click(await screen.findByRole("checkbox", { name: "Spaces" }));
  fireEvent.click(
    screen.getByRole("switch", { name: "Toggle enforce OAuth for MCP" }),
  );
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/workspace/update", {
      enforceMcpOauth: true,
    }),
  );
  clickButton("Save");
  await act(async () => {
    clickButton("Confirm");
  });
  finishOAuth();
  await waitFor(() => expect(client.isMutating()).toBe(0));

  expect(post).toHaveBeenLastCalledWith("/workspace/update", {
    mcpToolChanges: { get_space: false },
  });
  expect(checkbox("Spaces").checked).toBe(false);
  expect(store.get(workspaceAtom).settings.ai).toEqual({ ...oauth, mcpTools });
  expect(client.getQueryData(["currentUser"])).toEqual(
    store.get(currentUserAtom),
  );
});

it.each([
  ["Toggle enforce OAuth for MCP", { mcp: true, enforceMcpOauth: true }],
  ["Model Context Protocol (MCP)", { mcp: false }],
] as const)(
  "updates the cached workspace after changing %s",
  async (name, ai) => {
    vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: tools })
      .mockResolvedValueOnce({ data: { settings: { ai } } });
    const { store, client } = renderSettings();
    client.setQueryData(["currentUser"], store.get(currentUserAtom));
    fireEvent.click(screen.getByRole("switch", { name }));
    await waitFor(() =>
      expect(store.get(workspaceAtom).settings.ai).toEqual(ai),
    );
    expect(client.getQueryData(["currentUser"])).toEqual(
      store.get(currentUserAtom),
    );
  },
);

it("requests tools only when MCP is enabled and licensed", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: tools });
  const { store } = renderSettings({ mcp: false });
  expect(post).not.toHaveBeenCalled();
  act(() => {
    store.set(entitlementAtom, { cloud: false, tier: "free", features: [] });
    store.set(workspaceAtom, {
      ...store.get(workspaceAtom),
      settings: { ai: { mcp: true } },
    });
  });
  expect(post).not.toHaveBeenCalled();
  act(() => {
    store.set(entitlementAtom, {
      cloud: false,
      tier: "business",
      features: [Feature.MCP],
    });
  });
  await screen.findByRole("checkbox", { name: "All tools" });
  expect(post).toHaveBeenCalledWith("/mcp/tools");
});

it.each([
  { cloud: false, tier: "business" },
  { cloud: true, tier: "standard" },
] as const)(
  "allows tool changes on $tier while OAuth enforcement stays locked",
  async ({ cloud, tier }) => {
    const mcpTools = ["get_page", "create_page"];
    vi.spyOn(api, "post")
      .mockResolvedValueOnce({ data: tools })
      .mockResolvedValueOnce({
        data: { settings: { ai: { mcp: true, mcpTools } } },
      });
    const { store } = renderSettings({
      entitlements: { cloud, tier, features: [Feature.MCP] },
      mcpTools: ["get_page"],
    });
    await screen.findByRole("checkbox", { name: "All tools" });
    const oauth = screen.getByRole<HTMLInputElement>("switch", {
      name: "Toggle enforce OAuth for MCP",
    });
    expect(oauth.disabled).toBe(true);
    clickButton("Expand Pages");
    const create = await screen.findByRole<HTMLInputElement>("checkbox", {
      name: "create_page",
    });
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    clickButton("Save");
    clickButton("Confirm");
    await waitFor(() =>
      expect(store.get(workspaceAtom).settings.ai.mcpTools).toEqual(mcpTools),
    );
  },
);

it("keeps selection unavailable until a failed catalog load is retried", async () => {
  let finishRetry: () => void;
  const pending = new Promise<void>((resolve) => {
    finishRetry = resolve;
  });
  vi.spyOn(api, "post")
    .mockRejectedValueOnce(new Error())
    .mockImplementationOnce(async () => {
      await pending;
      return { data: tools } as Awaited<ReturnType<typeof api.post>>;
    });
  renderSettings();
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(retry);
  await waitFor(() => expect(retry.hasAttribute("disabled")).toBe(true));
  expect(screen.getByRole("alert")).toBeTruthy();
  finishRetry();
  expect(await screen.findByText("3/3 tools")).toBeTruthy();
});

it("keeps failed changes in the draft and leaves workspace settings intact", async () => {
  vi.spyOn(api, "post")
    .mockResolvedValueOnce({ data: tools })
    .mockRejectedValueOnce(new Error());
  const { store } = renderSettings({ mcpTools: ["get_space"] });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Pages" }));
  clickButton("Save");
  clickButton("Confirm");
  await screen.findByText("Failed to update setting");
  expect(checkbox("All tools").checked).toBe(true);
  expect(store.get(workspaceAtom).settings.ai.mcpTools).toEqual(["get_space"]);
  clickButton("Discard");
  expect(checkbox("Pages").checked).toBe(false);
});
