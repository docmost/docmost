import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { CloudFile, CloudFolder } from "@docmost/editor-ext";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import * as integrations from "@/features/integration/services/integration-service";
import { StorageNodeView } from "./storage-node-view";
import { storageApi } from "./storage-service";

vi.mock("@/features/integration/services/integration-service", () => ({
  getInstalledIntegrations: vi.fn(), getMyConnections: vi.fn(),
}));
vi.mock("./storage-service", async importActual => ({
  ...await importActual<typeof import("./storage-service")>(),
  storageApi: { item: vi.fn(), page: vi.fn(), preview: vi.fn(), bytes: vi.fn() },
}));
vi.mock("react-i18next", async importActual => ({
  ...await importActual<typeof import("react-i18next")>(),
  useTranslation: () => ({ t: (key: string, options?: {app: string}) => key.replace("{{app}}", options?.app ?? "") }),
}));

const file = { itemId: "101", name: "Private financial report", webUrl: "https://app.box.com/file/101" };
const folder = { itemId: "102", name: "Confidential strategy", webUrl: "https://app.box.com/folder/102" };

function LegacyStorageBlocks() {
  const editor = useEditor({
    editable: false,
    extensions: [StarterKit, CloudFile.configure({view:StorageNodeView}), CloudFolder.configure({view:StorageNodeView})],
    content: { type: "doc", content: [
      {type:"cloudFile", attrs:{provider:"box",items:[file]}},
      {type:"cloudFolder", attrs:{provider:"box",...folder}},
    ] },
  });
  return <EditorContent editor={editor}/>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState({}, "", "/");
  vi.clearAllMocks();
});

it.each([
  { path: "/share/one/p/page", licensed: true, discovery: false },
  { path: "/SHARE/one/p/page", licensed: true, discovery: false },
  { path: "/%73hare/one/p/page", licensed: true, discovery: false },
  { path: "/d%6Fcs/space/page", licensed: true, discovery: false },
  { path: "/s/team/p/page", licensed: false, discovery: false },
  { path: "/s/team/p/page", licensed: true, discovery: true },
])("renders only generic links at $path with licensed=$licensed and discovery=$discovery", async ({path, licensed, discovery}) => {
  history.replaceState({}, "", path);
  Object.defineProperty(window, "matchMedia", {configurable:true, value:() => ({
    matches:false, addEventListener:vi.fn(), removeEventListener:vi.fn(),
  })});
  const store = createStore();
  store.set(currentUserAtom, {user:{id:"user"},workspace:{id:"workspace"}} as any);
  store.set(entitlementAtom, {features:licensed ? [Feature.INTEGRATIONS_ADVANCED] : []} as any);
  vi.mocked(integrations.getInstalledIntegrations).mockResolvedValue(discovery ? [] : [{id:"installation", workspaceId:"workspace", type:"box"}] as any);
  vi.mocked(integrations.getMyConnections).mockResolvedValue([{integrationId:"installation", type:"box", updatedAt:"today"}] as any);
  const queryClient = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(
    <MemoryRouter initialEntries={[path]}><Provider store={store}><QueryClientProvider client={queryClient}>
      <MantineProvider><LegacyStorageBlocks/></MantineProvider>
    </QueryClientProvider></Provider></MemoryRouter>,
  );
  await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(2));
  const links = screen.getAllByRole("link");
  if (discovery) expect(integrations.getInstalledIntegrations).toHaveBeenCalled();
  else expect(integrations.getInstalledIntegrations).not.toHaveBeenCalled();
  expect(integrations.getMyConnections).not.toHaveBeenCalled();
  for (const query of Object.values(storageApi)) expect(query).not.toHaveBeenCalled();
  expect(links.map(link => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Box file", file.webUrl], ["Box folder", folder.webUrl],
  ]);
  expect(screen.queryByText(file.name)).toBeNull();
  expect(screen.queryByText(folder.name)).toBeNull();
});
