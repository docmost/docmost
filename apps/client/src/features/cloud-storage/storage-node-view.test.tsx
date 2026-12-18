import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { CloudFile, CloudFolder, IntegrationMention, type CloudStorageProvider } from "@docmost/editor-ext";
import IntegrationMentionView from "@/features/editor/components/integration-link/integration-mention-view";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import * as config from "@/lib/config";
import * as integrations from "@/features/integration/services/integration-service";
import { StorageNodeView } from "./storage-node-view";
import { storageApi } from "./storage-service";

vi.mock("@/features/integration/services/integration-service", () => ({
  getInstalledIntegrations: vi.fn(),
  getMyConnections: vi.fn(),
  unfurlUrl: vi.fn(),
}));
// Node views import editor actions; keep their translation backend off the network.
vi.mock("@/i18n", () => ({ default: { t: (key: string) => key } }));
vi.mock("./storage-service", async (importActual) => ({
  ...(await importActual<typeof import("./storage-service")>()),
  storageApi: { item: vi.fn(), page: vi.fn(), preview: vi.fn(), bytes: vi.fn() },
}));
vi.mock("react-i18next", async (importActual) => ({
  ...(await importActual<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { app?: string; name?: string }) =>
      key.replace("{{app}}", options?.app ?? "").replace("{{name}}", options?.name ?? ""),
  }),
}));

const file = { itemId: "101", name: "Private financial report", webUrl: "https://app.box.com/file/101" };
const folder = { itemId: "102", name: "Confidential strategy", webUrl: "https://app.box.com/folder/102" };

function LegacyStorageBlocks({
  mention,
  content,
}: {
  mention?: { provider: CloudStorageProvider; url: string };
  content?: unknown[];
}) {
  const editor = useEditor({
    editable: false,
    extensions: [
      StarterKit,
      CloudFile.configure({ view: StorageNodeView }),
      CloudFolder.configure({ view: StorageNodeView }),
      IntegrationMention.configure({ view: IntegrationMentionView }),
    ],
    content: {
      type: "doc",
      content: content
        ? content
        : mention
        ? [{ type: "paragraph", content: [{ type: "integrationMention", attrs: mention }] }]
        : [
            { type: "cloudFile", attrs: { provider: "box", items: [file] } },
            { type: "cloudFolder", attrs: { provider: "box", ...folder } },
            {
              type: "cloudFolder",
              attrs: {
                provider: "dropbox",
                itemId: "id:xyz",
                name: "Private plans",
                webUrl: "https://www.dropbox.com/home/PrivatePlans",
              },
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "integrationMention",
                  attrs: {
                    provider: "dropbox",
                    url: "https://www.dropbox.com/home/PrivatePlans?preview=Draft.xlsx&docmost_item_id=id%3Aabc",
                  },
                },
              ],
            },
          ],
    },
  });
  return <EditorContent editor={editor} />;
}

it.each([
  {
    provider: "dropbox",
    reference: "https://www.dropbox.com/home?docmost_item_id=id%3Axyz",
    resolved: "https://www.dropbox.com/home/MyMount?preview=Plan.pdf",
  },
  { provider: "box", reference: "https://app.box.com/s/sharekey", resolved: "https://app.box.com/file/123" },
] as const)(
  "opens the viewer-resolved $provider destination on an authorized mention",
  async ({ provider, reference, resolved }) => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
    const store = createStore();
    store.set(currentUserAtom, { user: { id: "user" }, workspace: { id: "workspace" } } as any);
    store.set(entitlementAtom, { features: [Feature.INTEGRATIONS_ADVANCED] } as any);
    vi.mocked(integrations.getInstalledIntegrations).mockResolvedValue([
      { id: "install", workspaceId: "workspace", type: provider },
    ] as any);
    vi.mocked(integrations.getMyConnections).mockResolvedValue([
      { integrationId: "install", updatedAt: "now" },
    ] as any);
    vi.mocked(integrations.unfurlUrl).mockResolvedValue({ provider, title: "Current plan", url: resolved });
    render(
      <MemoryRouter initialEntries={["/s/team/p/page"]}>
        <Provider store={store}>
          <QueryClientProvider client={new QueryClient()}>
            <MantineProvider>
              <LegacyStorageBlocks mention={{ provider, url: reference }} />
            </MantineProvider>
          </QueryClientProvider>
        </Provider>
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: /Current plan/ });
    expect(link.getAttribute("href")).toBe(resolved);
    expect(integrations.unfurlUrl).toHaveBeenCalledWith({ url: reference });
  },
);

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState({}, "", "/");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it.each([
  { path: "/share/one/p/page", licensed: true, discovery: false },
  { path: "/SHARE/one/p/page", licensed: true, discovery: false },
  { path: "/%73hare/one/p/page", licensed: true, discovery: false },
  { path: "/d%6Fcs/space/page", licensed: true, discovery: false },
  { path: "/s/team/p/page", licensed: false, discovery: false },
  { path: "/s/team/p/page", licensed: true, discovery: true },
  { path: "/s/team/p/page", licensed: true, discovery: false, cloud: true },
])(
  "renders only generic links at $path with licensed=$licensed and discovery=$discovery",
  async ({ path, licensed, discovery, cloud }) => {
    if (cloud) vi.spyOn(config, "isCloud").mockReturnValue(true);
    history.replaceState({}, "", path);
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
    const store = createStore();
    store.set(currentUserAtom, { user: { id: "user" }, workspace: { id: "workspace" } } as any);
    store.set(entitlementAtom, { features: licensed ? [Feature.INTEGRATIONS_ADVANCED] : [] } as any);
    vi.mocked(integrations.getInstalledIntegrations).mockResolvedValue(
      discovery ? [] : ([{ id: "installation", workspaceId: "workspace", type: "box" }] as any),
    );
    vi.mocked(integrations.getMyConnections).mockResolvedValue([
      { integrationId: "installation", type: "box", updatedAt: "today" },
    ] as any);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={[path]}>
        <Provider store={store}>
          <QueryClientProvider client={queryClient}>
            <MantineProvider>
              <LegacyStorageBlocks />
            </MantineProvider>
          </QueryClientProvider>
        </Provider>
      </MemoryRouter>,
    );
    const pageLinks = () => screen.getAllByRole("link").filter((link) => !link.closest(".print-only"));
    await waitFor(() => expect(pageLinks()).toHaveLength(4));
    const links = pageLinks();
    if (cloud) {
      expect(screen.queryAllByText(/unavailable in this workspace/)).toHaveLength(0);
      expect(integrations.unfurlUrl).not.toHaveBeenCalled();
      expect(storageApi.item).not.toHaveBeenCalled();
    }
    if (discovery) expect(integrations.getInstalledIntegrations).toHaveBeenCalled();
    else expect(integrations.getInstalledIntegrations).not.toHaveBeenCalled();
    expect(integrations.getMyConnections).not.toHaveBeenCalled();
    for (const query of Object.values(storageApi)) expect(query).not.toHaveBeenCalled();
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Box file", file.webUrl],
      ["Box folder", folder.webUrl],
      ["Dropbox folder", "https://www.dropbox.com/home?docmost_item_id=id%3Axyz"],
      ["Dropbox link", "https://www.dropbox.com/home?docmost_item_id=id%3Aabc"],
    ]);
    expect(links[3].getAttribute("title")).not.toContain("PrivatePlans");
    expect(screen.queryByText(file.name)).toBeNull();
    expect(screen.queryByText(folder.name)).toBeNull();
    for (const name of [file.name, folder.name, "Private plans"]) expect(document.body.textContent).not.toContain(name);
    const printLinks = screen.getAllByRole("link").filter((link) => link.closest(".print-only"));
    expect(printLinks.map((link) => link.getAttribute("href"))).toEqual(
      links.slice(0, 3).map((link) => link.getAttribute("href")),
    );
  },
);

it("prints one link per cloud file item", async () => {
  const unnamed = { itemId: "103", name: "", webUrl: "https://app.box.com/file/103" };
  const store = createStore();
  store.set(currentUserAtom, { user: { id: "user" }, workspace: { id: "workspace" } } as any);
  store.set(entitlementAtom, { features: [] } as any);
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
  render(
    <MemoryRouter initialEntries={["/s/team/p/page"]}>
      <Provider store={store}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MantineProvider>
            <LegacyStorageBlocks
              content={[{ type: "cloudFile", attrs: { provider: "box", items: [file, unnamed] } }]}
            />
          </MantineProvider>
        </QueryClientProvider>
      </Provider>
    </MemoryRouter>,
  );
  const named = await screen.findByRole("link", { name: `Box file: ${file.webUrl}` });
  expect(named.getAttribute("href")).toBe(file.webUrl);
  expect(document.body.textContent).not.toContain(file.name);
  const bare = screen.getByRole("link", { name: `Box file: ${unnamed.webUrl}` });
  expect(bare.getAttribute("href")).toBe(unnamed.webUrl);
});
