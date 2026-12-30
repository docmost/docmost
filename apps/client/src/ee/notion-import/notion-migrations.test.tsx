import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api-client";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import NotionMigrations from "./notion-migrations";
import type { ImportIssue, ImportItem, RunInfo, SourcePerson } from "./notion-import.types";
import { initialPlan } from "./notion-plan";

vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));
vi.mock("@/i18n.ts", () => ({ default: { language: "en-US" } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_, k) => String(values?.[k] ?? "")),
    i18n: { language: "en-US" },
  }),
}));

const rootA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const rootB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const rootC = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const id = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const runPath = "/settings/migrations/" + id;

function fixture(initial: Partial<RunInfo> = {}) {
  const run: RunInfo = {
    id, actorId: "current-admin", sourceName: "Editorial team", status: "awaiting_review", phase: "preflight",
    createdAt: "2026-11-18T07:00:00Z", updatedAt: "2026-11-18T07:00:00Z", completedAt: null,
    sourceWorkspaceId: "notion-source", connected: true, generation: 1, roots: [rootA, rootB, rootC],
    rootTitles: { [rootA]: "Handbook", [rootB]: "Projects", [rootC]: "Playbooks" },
    unavailableRoots: null,
    planVersion: 1, plan: null, counts: [], issues: [], lastError: null, userLabels: {},
    defaultSpaces: [{ name: "Existing knowledge", slug: "existing", role: "reader" }], ...initial,
  };
  const runs = [run];
  const people: SourcePerson[] = [
    { sourceId: "alex", name: "Alex", email: "alex@example.test", userType: "person", destinationId: null, provisioned: false },
    { sourceId: "sam", name: "Sam", email: "sam@example.test", userType: "person", destinationId: null, provisioned: false },
    { sourceId: "guest", name: "Guest", email: null, userType: "person", destinationId: null, provisioned: false },
  ];
  const items: ImportItem[] = [];
  const previews: unknown[] = [];
  const issues: ImportIssue[] = [];
  const requests: { action: string; body: Record<string, any> }[] = [];
  let discoveryReads = 0;
  vi.mocked(api.post).mockImplementation(async (path, input) => {
    const body = input as Record<string, any>;
    const action = path.replace("/imports/notion", "");
    requests.push({ action, body });
    const data = () => {
      switch (action) {
        case "": {
          const filtered = runs.filter((entry) => !body.status || entry.status === body.status);
          return { items: filtered.slice(body.offset, body.offset + body.limit), hasMore: body.offset + body.limit < filtered.length };
        }
        case "/info":
          if (run.status === "discovering" && ++discoveryReads > 1) run.status = "awaiting_review";
          return run;
        case "/create": return run;
        case "/connect":
          run.connected = true;
          run.canBrowseTeamspaces = Boolean(body.adminToken && body.mapTeamspaces);
          run.sourceName = "Editorial team";
          return run;
        case "/teamspaces":
          return previews.shift() ?? {
            status: "ready", unmatched: 1, incomplete: false,
            teams: [
              { name: "Engineering", roots: [{ id: rootA, title: "Handbook", type: "page" }, { id: rootB, title: "Projects", type: "database" }] },
              { name: "Support", roots: [{ id: rootC, title: "Playbooks", type: "page" }] },
            ],
          };
        case "/search":
          if (!body.query) {
            if (!body.cursor) return { items: [], nextCursor: "past-nested" };
            const projects = { id: rootB, title: "Projects", type: "database" };
            return body.cursor === "past-nested"
              ? { items: [projects], nextCursor: "more-top-level" }
              : { items: [projects, { id: rootC, title: "Playbooks", type: "page" }], nextCursor: null };
          }
          return body.cursor
            ? { items: [{ id: rootB, title: "Projects", type: "database" }], nextCursor: null }
            : { items: [{ id: rootA, title: "Handbook", type: "page" }], nextCursor: "next-roots" };
        case "/discover":
          run.roots = body.roots; run.planVersion++; run.generation++;
          run.status = "discovering"; run.plan = null; return run;
        case "/exclude-unavailable":
          run.roots = run.roots.filter((root) => !body.roots.includes(root));
          run.unavailableRoots = null; run.planVersion++; return run;
        case "/items": {
          const list = body.type === "user" ? people : items.filter((item) =>
            (!body.type || item.sourceType === body.type) && (!body.stage || item.stage === body.stage));
          return { items: list.slice(body.offset, body.offset + body.limit), hasMore: body.offset + body.limit < list.length };
        }
        case "/issues": return { items: issues.slice(body.offset, body.offset + body.limit), hasMore: false };
        case "/snapshot": return {
          name: "Contributors", members_complete: false,
          members: [{ member: { user_id: "alex" } }, { user_id: "unmapped" }],
        };
        case "/update-plan":
          if (body.planVersion !== run.planVersion) throw { isAxiosError: true, response: { status: 409, data: { message: "The migration plan has changed." } } };
          run.plan = body.plan; run.planVersion++; return run;
        case "/start": run.phase = "verification"; run.status = "awaiting_review"; return run;
        case "/apply-access": run.phase = "permissions"; run.status = "completed"; run.connected = false; return run;
        case "/remove-credentials": run.connected = false; return run;
        case "/cancel": run.status = "canceled"; run.connected = false; return run;
        case "/acknowledge": issues.find((i) => i.id === body.issueId).acknowledgedAt = "2026-11-18T07:10:00Z"; return run;
        case "/resolve": items.find((i) => i.id === body.itemId).stage = body.decision === "skip" ? "skipped" : "skeleton"; run.counts = []; return run;
        case "/resume": run.status = "running"; return run;
        default: throw new Error("Unexpected fixture request " + action);
      }
    };
    return { data: structuredClone(data()) };
  });
  return { run, runs, items, issues, requests, previews };
}

function open(path = runPath, role = "admin", licensed = true) {
  const store = createStore();
  store.set(currentUserAtom, { user: { role, id: "current-admin" }, workspace: { id: "test-workspace" } } as ICurrentUser);
  store.set(entitlementAtom, { features: licensed ? [Feature.NOTION_IMPORT] : [], tier: licensed ? "enterprise" : "free", cloud: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<Provider store={store}><QueryClientProvider client={client}>
    <MantineProvider env="test"><ModalsProvider><HelmetProvider>
      <MemoryRouter initialEntries={[path]}><Routes>
        <Route path="/settings/migrations/:importId?" element={<NotionMigrations />} />
      </Routes></MemoryRouter>
    </HelmetProvider></ModalsProvider></MantineProvider>
  </QueryClientProvider></Provider>);
  return client;
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
async function chooseOption(field: HTMLElement, name: string) {
  fireEvent.click(field);
  fireEvent.click(await screen.findByRole("option", { name }));
}
async function confirm(name: string) {
  if (name === "Remove saved credentials" || name === "Cancel migration") {
    fireEvent.click(button("Migration actions"));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  } else {
    fireEvent.click(await screen.findByRole("button", { name }));
  }
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  Object.defineProperty(document, "fonts", { configurable: true, value: new EventTarget() });
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", vi.fn().mockImplementation((media: string) => ({
    matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(),
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Workspace Notion migrations", () => {
  it("denies a member on a directly opened run before reading private data", async () => {
    const { requests } = fixture();
    open(runPath, "member");
    expect(await screen.findByText("Only workspace owners and admins can manage migrations.")).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it("shows activity only on queued, discovering and running migrations", async () => {
    const { run, runs } = fixture();
    for (const status of ["queued", "discovering", "running", "draft", "paused", "needs_attention", "failed", "completed", "canceled"] as const) {
      runs.push({ ...run, id: status, status });
    }
    open("/settings/migrations");
    expect(await screen.findByRole("progressbar", { name: "Queued" })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Discovering content" })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Running" })).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
  });

  it("filters migrations by status and returns to the first page when the selection changes", async () => {
    const { run, runs, requests } = fixture();
    runs.push(...Array.from({ length: 20 }, (_, i) => ({ ...run, id: String(i), sourceName: `Migration ${i}` })));
    open("/settings/migrations");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(requests.at(-1)?.body.offset).toBe(20));
    const status = screen.getByRole("combobox", { name: "Status" });
    await chooseOption(status, "Completed");
    expect(await screen.findByText("No migrations found.")).toBeTruthy();
    expect(requests.at(-1)?.body).toEqual({ offset: 0, limit: 20, status: "completed" });
    await chooseOption(status, "All statuses");
    expect(await screen.findByRole("link", { name: "Editorial team" })).toBeTruthy();
    expect(requests.at(-1)?.body).toEqual({ offset: 0, limit: 20, status: undefined });
  });

  it("keeps reports, cancellation and credential removal available after entitlement lapse", async () => {
    const { requests } = fixture({ status: "paused", phase: "content" });
    open("/settings/migrations", "owner", false);
    expect(button("New migration").disabled).toBe(true);
    fireEvent.click(await screen.findByRole("link", { name: "Editorial team" }));
    expect((await screen.findByRole("button", { name: "Download report" }) as HTMLButtonElement).disabled).toBe(false);
    expect(button("Resume migration").disabled).toBe(true);
    fireEvent.click(button("Migration actions"));
    expect(await screen.findByRole("menuitem", { name: "Cancel migration" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Replace credentials" })).toBeNull();
    fireEvent.click(button("Migration actions"));
    await confirm("Remove saved credentials");
    await confirm("Cancel migration");
    expect(await screen.findByText("Canceled")).toBeTruthy();
    expect(requests.filter((r) => ["/cancel", "/remove-credentials"].includes(r.action))).toEqual([
      { action: "/remove-credentials", body: { importId: id } }, { action: "/cancel", body: { importId: id } },
    ]);
  });

  it("connects with separate private tokens, follows root search pages and polls explicit discovery", async () => {
    const { requests, run } = fixture({ status: "draft", roots: [], generation: 0, planVersion: 0, connected: false, sourceName: null });
    const client = open("/settings/migrations", "owner");
    fireEvent.click(button("New migration"));
    fireEvent.change(await screen.findByLabelText("Notion connection token", { exact: false }), { target: { value: "private-content-token" } });
    fireEvent.change(screen.getByLabelText("Notion Enterprise admin token (optional)"), { target: { value: "private-org-token" } });
    const useTeams = screen.getByRole("checkbox", { name: "Map Notion teamspaces" }) as HTMLInputElement;
    expect(useTeams.checked).toBe(true);
    fireEvent.click(useTeams);
    fireEvent.click(button("Connect"));
    fireEvent.change(await screen.findByLabelText("Search Notion"), { target: { value: "team" } });
    fireEvent.click(button("Search"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Handbook" }));
    fireEvent.click(button("Next search results"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Projects" }));
    fireEvent.click(button("Add by link or ID"));
    fireEvent.change(screen.getByLabelText("Notion links or IDs"), { target: { value: "https://www.notion.so/Handbook-" + rootA.replace(/-/g, "") + "\n" + rootC } });
    fireEvent.click(button("Add to selection"));
    expect(screen.getByText("Selected content (3)")).toBeTruthy();
    fireEvent.click(button("Discover content"));
    expect(await screen.findByText("Discovering content")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Discovering content" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Review migration plan" }, { timeout: 6000 })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(requests.find((r) => r.action === "/connect")?.body).toEqual({
      importId: id, token: "private-content-token", adminToken: "private-org-token", mapTeamspaces: false,
    });
    expect(requests.filter((r) => r.action === "/search" && r.body.query).map((r) => r.body.cursor)).toEqual([undefined, "next-roots"]);
    expect(requests.some((r) => r.action === "/teamspaces")).toBe(false);
    expect(requests.find((r) => r.action === "/discover")?.body).toEqual({ importId: id, planVersion: 0, roots: [rootA, rootB, rootC] });
    expect(JSON.stringify([client.getQueryCache().getAll().map((q) => [q.queryKey, q.state]), client.getMutationCache().getAll(), localStorage, document.body.textContent, run]))
      .not.toContain("private-content-token");
  }, 12000);

  it("opens teamspaces with both tokens and discovers only the chosen team's pages and databases", async () => {
    const { requests, previews } = fixture({ status: "draft", connected: false, roots: [], generation: 0, planVersion: 0 });
    previews.push({ status: "searching", count: 3 });
    open();
    const content = await screen.findByLabelText("Notion connection token", { exact: false });
    fireEvent.change(content, { target: { value: "adm_fixture" } });
    fireEvent.click(button("Connect"));
    expect(requests.some((r) => r.action === "/connect")).toBe(false);
    fireEvent.change(content, { target: { value: "private-content-token" } });
    fireEvent.change(screen.getByLabelText("Notion Enterprise admin token (optional)"), { target: { value: "adm_fixture" } });
    fireEvent.click(button("Connect"));
    expect(await screen.findByText(/Scanning Notion/)).toBeTruthy();
    const team = await screen.findByRole("checkbox", { name: "Engineering" }, { timeout: 4000 });
    expect(button("Discover content").disabled).toBe(true);
    expect(screen.getByText(/couldn’t be matched/)).toBeTruthy();
    expect(screen.getByText("Teamspaces with selected content (0 of 2)")).toBeTruthy();
    fireEvent.click(team);
    expect(screen.getByText("Teamspaces with selected content (1 of 2)")).toBeTruthy();
    expect(screen.getByText("Selected content (2)")).toBeTruthy();
    expect(requests.some((r) => ["/search", "/discover"].includes(r.action))).toBe(false);
    fireEvent.click(button("Discover content"));
    await waitFor(() => expect(requests.find((r) => r.action === "/discover")?.body)
      .toEqual({ importId: id, planVersion: 0, roots: [rootA, rootB] }));
  }, 8000);

  it("lets admins narrow a teamspace and add individual pages without duplicates", async () => {
    const { requests } = fixture({ status: "draft", canBrowseTeamspaces: true, roots: [], generation: 0, planVersion: 0 });
    open();
    const engineering = await screen.findByRole("checkbox", { name: "Engineering" });
    fireEvent.click(engineering);
    fireEvent.click(button("Show content in Engineering"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Handbook" }));
    expect(engineering.getAttribute("data-indeterminate")).toBeTruthy();
    expect(screen.getByText("Teamspaces with selected content (1 of 2)")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Pages and databases" }));
    expect((await screen.findByRole("checkbox", { name: "Projects" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(button("Load more"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Playbooks" }));
    fireEvent.click(screen.getByRole("tab", { name: "Teamspaces" }));
    const support = await screen.findByRole("checkbox", { name: "Support" });
    expect((support as HTMLInputElement).checked).toBe(true);
    fireEvent.click(support);
    fireEvent.click(button("Discover content"));
    await waitFor(() => expect(requests.find((r) => r.action === "/discover")?.body.roots).toEqual([rootB]));
  });

  it("offers manual selection and a retry if the teamspace report fails or has no matches", async () => {
    const { requests, previews } = fixture({ status: "draft", canBrowseTeamspaces: true, roots: [], generation: 0 });
    previews.push({ status: "failed" }, { status: "ready", teams: [], unmatched: 5, incomplete: false });
    open();
    expect(await screen.findByText(/Couldn’t load teamspaces/)).toBeTruthy();
    fireEvent.click(button("Refresh teamspaces"));
    expect(await screen.findByText("No matching teamspaces")).toBeTruthy();
    expect(requests.filter((r) => r.action === "/teamspaces").at(-1)?.body.refresh).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Pages and databases" }));
    expect(await screen.findByRole("checkbox", { name: "Projects" })).toBeTruthy();
    expect(requests.some((r) => r.action === "/discover")).toBe(false);
  });

  it("browses top-level content by default, skips nested-only batches and keeps selections across search", async () => {
    const { requests } = fixture({ status: "draft", roots: [], rootTitles: {}, generation: 0, planVersion: 0 });
    open();
    const projects = await screen.findByRole("checkbox", { name: "Projects" });
    expect(screen.getByText("Top-level pages and databases")).toBeTruthy();
    expect(requests.filter((r) => r.action === "/search").map((r) => r.body.cursor)).toEqual([undefined, "past-nested"]);
    fireEvent.click(projects);
    fireEvent.click(button("Load more"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Playbooks" }));
    expect(screen.getAllByRole("checkbox", { name: "Projects" })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Search Notion"), { target: { value: "handbook" } });
    fireEvent.click(button("Search"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Handbook" }));
    expect(screen.queryByRole("checkbox", { name: "Playbooks" })).toBeNull();
    fireEvent.click(button("Back to top level"));
    expect((await screen.findByRole("checkbox", { name: "Projects" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Selected content (3)")).toBeTruthy();
    expect(requests.some((r) => r.action === "/discover")).toBe(false);
    fireEvent.click(button("Discover content"));
    await waitFor(() => expect(requests.find((r) => r.action === "/discover")?.body.roots).toEqual([rootB, rootC, rootA]));
  });

  it("waits for Change selected content and keeps choices across a teamspace search", async () => {
    const { requests, previews, run } = fixture({ canBrowseTeamspaces: true, roots: [rootA] });
    previews.push({
      status: "ready", unmatched: 0, incomplete: true,
      teams: ["Engineering", "Support", "Design", "Sales", "Research", "Marketing"].map((name, index) => ({
        name, roots: [{ id: index === 0 ? rootA : rootB.slice(0, -1) + index, title: name + " home", type: "page" }],
      })),
    });
    const client = open();
    const panel = await screen.findByRole("button", { name: "Change selected content" });
    expect(requests.some((r) => r.action === "/teamspaces")).toBe(false);
    fireEvent.click(panel);
    const search = await screen.findByLabelText("Search teamspaces");
    expect(screen.getByText(/incomplete report/)).toBeTruthy();
    fireEvent.change(search, { target: { value: "des" } });
    expect(screen.queryByRole("checkbox", { name: "Engineering" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Design" }));
    expect(screen.getByText("Teamspaces with selected content (2 of 6)")).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });
    expect((screen.getByRole("checkbox", { name: "Engineering" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Selected content (2)")).toBeTruthy();
    expect(requests.filter((r) => r.action === "/teamspaces")).toHaveLength(1);
    expect(requests.some((r) => ["/search", "/discover"].includes(r.action))).toBe(false);

    fireEvent.change(search, { target: { value: "des" } });
    run.updatedAt = "2026-11-18T07:01:00Z";
    await client.invalidateQueries({ queryKey: ["notion-migrations"] });
    expect(await screen.findByRole("checkbox", { name: "Engineering" })).toBeTruthy();
    expect(screen.queryByLabelText("Search teamspaces")).toBeNull();
  });

  it("only loads top-level content when the selection panel opens and supports refreshing shared items", async () => {
    const { requests } = fixture();
    open();
    const panel = await screen.findByRole("button", { name: "Change selected content" });
    expect(requests.some((r) => r.action === "/search")).toBe(false);
    fireEvent.click(panel);
    expect(await screen.findByRole("checkbox", { name: "Projects" })).toBeTruthy();
    fireEvent.click(button("Refresh"));
    await waitFor(() => expect(requests.filter((r) => r.action === "/search" && !r.body.cursor)).toHaveLength(2));
    expect(requests.some((r) => r.action === "/discover")).toBe(false);
  });

  it("limits bulk selection to the loaded list and preserves a separately selected page", async () => {
    const { requests } = fixture({ status: "draft", roots: [rootA], generation: 0 });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("checkbox", { name: "Playbooks" })).toBeTruthy();
    const all = screen.getByRole("checkbox", { name: "Select all shown" });
    fireEvent.click(all);
    expect(screen.getByText("Selected content (3)")).toBeTruthy();
    fireEvent.click(all);
    expect(screen.getByText("Selected content (1)")).toBeTruthy();
    fireEvent.click(button("Discover content"));
    await waitFor(() => expect(requests.find((r) => r.action === "/discover")?.body.roots).toEqual([rootA]));
  });

  it("identifies the unavailable selection before planning and excludes it only on confirmation", async () => {
    const { requests } = fixture({
      rootTitles: { [rootA]: "Handbook", [rootB]: "Projects" },
      unavailableRoots: { ids: [rootC], canExclude: true },
    });
    open();
    const link = await screen.findByRole("link", { name: rootC });
    expect(link.getAttribute("href")).toBe("https://www.notion.so/" + rootC.replace(/-/g, ""));
    expect(screen.queryByRole("button", { name: "Save plan" })).toBeNull();
    fireEvent.click(button("Change selected content"));
    expect(await screen.findByLabelText("Remove " + rootC)).toBeTruthy();
    fireEvent.click(button("Continue with available content"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("2 of 3");
    expect(requests.some((r) => r.action === "/exclude-unavailable")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Exclude and continue" }));
    expect(await screen.findByRole("button", { name: "Save plan" })).toBeTruthy();
    expect(requests.filter((r) => r.action === "/exclude-unavailable")).toEqual([
      { action: "/exclude-unavailable", body: { importId: id, planVersion: 1, roots: [rootC] } },
    ]);
    await waitFor(() => expect(screen.queryByLabelText("Remove " + rootC)).toBeNull());
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(requests.find((r) => r.action === "/update-plan")?.body.plan.spaces[0].roots)
      .toEqual([rootA, rootB]));
    expect(requests.some((r) => ["/start", "/discover", "/acknowledge"].includes(r.action))).toBe(false);
  });

  it("keeps unavailable selections for a retry when nothing can be excluded safely", async () => {
    const { requests } = fixture({ roots: [rootC], rootTitles: {}, unavailableRoots: { ids: [rootC], canExclude: false } });
    open();
    expect(await screen.findByRole("link", { name: rootC })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue with available content" })).toBeNull();
    fireEvent.click(button("Change selected content"));
    fireEvent.click(await screen.findByRole("button", { name: "Refresh discovery" }));
    fireEvent.click(button("Replace inventory and discover"));
    await waitFor(() => expect(requests.find((r) => r.action === "/discover")?.body.roots).toEqual([rootC]));
  });

  it("keeps an unsaved plan when credentials are replaced and discards a canceled token", async () => {
    const { requests } = fixture();
    open();
    const spaceName = await screen.findByLabelText("Space name", { exact: false });
    fireEvent.change(spaceName, { target: { value: "Unsaved space" } });
    async function replacementToken() {
      fireEvent.click(button("Migration actions"));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Replace credentials" }));
      return await screen.findByLabelText("Notion connection token", { exact: false });
    }
    fireEvent.change(await replacementToken(), { target: { value: "discarded-token" } });
    fireEvent.click(button("Cancel"));
    expect(requests.filter((request) => request.action === "/connect")).toEqual([]);

    const token = await replacementToken();
    expect((token as HTMLInputElement).value).toBe("");
    fireEvent.change(token, { target: { value: "replacement-token" } });
    fireEvent.click(button("Connect"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Replace credentials" })).toBeNull());
    expect(requests.filter((request) => request.action === "/connect")).toEqual([
      { action: "/connect", body: { importId: id, token: "replacement-token", adminToken: undefined } },
    ]);
    expect((screen.getByLabelText("Space name", { exact: false }) as HTMLInputElement).value).toBe("Unsaved space");
  });

  it("loads the review report on demand and keeps the inventory selection when it is reopened", async () => {
    const { requests } = fixture({ issues: [{ severity: "warning", count: 2 }] });
    open();
    const report = await screen.findByRole("button", { name: /Migration report.*Issues \(2\)/ });
    expect(requests.some(({ action }) => action === "/issues")).toBe(false);
    fireEvent.click(report);
    fireEvent.click(await screen.findByRole("tab", { name: "Inventory" }));
    await chooseOption(await screen.findByRole("combobox", { name: "Type" }), "Database");
    await waitFor(() => expect(requests.some(({ action, body }) => action === "/items" && body.type === "database")).toBe(true));
    fireEvent.click(report);
    await waitFor(() => expect(screen.queryByRole("tab", { name: "Inventory" })).toBeNull());
    fireEvent.click(report);
    const filter = await screen.findByRole("combobox", { name: "Type" });
    expect((filter as HTMLInputElement).value).toBe("Database");
    fireEvent.click(screen.getByRole("tab", { name: "Notion users" }));
    const users = await screen.findByRole("table", { name: "Notion users" });
    expect(await within(users).findByText("alex@example.test")).toBeTruthy();
  });

  it("identifies oversized teamspace audiences and keeps their pages assigned without viewers", async () => {
    const { run } = fixture({
      teamspaces: [{ name: "Product", slug: "product", roots: [rootA, rootB, rootC],
        memberIds: [], skippedMembers: 0, manualViewers: true }],
    });
    open();
    expect(await screen.findByText(/The viewer list for Product was too large/)).toBeTruthy();
    expect(screen.getByText(/Matched 3 of 3 selected items to 1 Notion teamspaces?\b/)).toBeTruthy();
    expect(screen.queryByText(/No members were matched/)).toBeNull();
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan?.spaces).toMatchObject([
      { name: "Product", roots: [rootA, rootB, rootC], grants: [] },
    ]));
  });

  it("pages and searches large teams without editing the wrong member or dropping hidden viewers", async () => {
    const memberIds = Array.from({ length: 30 }, (_, i) => "user-" + i);
    const { run } = fixture({
      defaultUsers: memberIds.map((sourceId) => ({ sourceId, mode: "match" })),
      userLabels: Object.fromEntries(memberIds.map((id, i) => [id, "Person " + i])),
      teamspaces: [{ name: "Product", slug: "product", roots: [rootA, rootB, rootC], memberIds, skippedMembers: 0 }],
    });
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Access" }));
    expect(screen.queryByRole("combobox", { name: "Access role for Person 28 in Product" })).toBeNull();
    fireEvent.click(button("Next"));
    await chooseOption(screen.getByRole("combobox", { name: "Access role for Person 28 in Product" }), "Can edit");
    fireEvent.change(screen.getByLabelText("Search access in Product"), { target: { value: "person 12" } });
    fireEvent.click(button("Remove access for Person 12 in Product"));
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan?.spaces[0].grants).toEqual(
      memberIds.filter((id) => id !== "user-12").map((userId) => ({
        userId, role: userId === "user-28" ? "writer" : "reader",
      })),
    ));
  });

  it("lets admins place unmatched content and change suggested teamspace access before saving", async () => {
    const { run, requests } = fixture({
      defaultUsers: [{ sourceId: "alex", mode: "match" }],
      userLabels: { alex: "Alex" },
      teamspaces: [{ name: "Product", slug: "product", roots: [rootA, rootB], memberIds: ["alex"], skippedMembers: 0 }],
    });
    open();
    const other = await screen.findByRole("combobox", { name: "Destination for Playbooks" });
    expect((other as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("combobox", { name: "Destination for Projects" }) as HTMLInputElement).value).toBe("Product");
    fireEvent.click(button("Save plan"));
    expect(await screen.findByText(/Choose a space for each selected page or database and assign/)).toBeTruthy();
    await chooseOption(other, "Product");
    fireEvent.click(screen.getByRole("tab", { name: "Access" }));
    const grant = await screen.findByRole("combobox", { name: "Access role for Alex in Product" });
    expect((grant as HTMLInputElement).value).toBe("Can view");
    await chooseOption(grant, "Can edit");
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan?.spaces).toMatchObject([
      { name: "Product", roots: [rootA, rootB, rootC], grants: [{ userId: "alex", role: "writer" }] },
    ]));
    expect(requests.some(({ action }) => action === "/start" || action === "/apply-access")).toBe(false);
  });

  it("keeps large assignments and review details collapsed, searchable and paginated", async () => {
    const roots = Array.from({ length: 1000 }, (_, i) => "source-" + i);
    const { run } = fixture({
      roots, rootTitles: Object.fromEntries(roots.map((id, i) => [id, "Page " + (i + 1)])),
      teamspaces: [{ name: "Product", slug: "product", roots, memberIds: [], skippedMembers: 0 }],
    });
    open();
    const assignments = await screen.findByRole("button", { name: /Content assignments/ });
    expect(screen.queryByRole("combobox", { name: /Destination for/ })).toBeNull();
    fireEvent.click(assignments);
    expect(await screen.findAllByRole("combobox", { name: /Destination for/ })).toHaveLength(10);
    fireEvent.click(button("Next"));
    expect(screen.getByRole("combobox", { name: "Destination for Page 11" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search assignments"), { target: { value: "page 1000" } });
    expect(screen.getAllByRole("combobox", { name: /Destination for/ })).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "Destination for Page 1000" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Review" }));
    expect(screen.queryByText("Page 1")).toBeNull();
    const content = screen.getByRole("button", { name: "Selected content in Product" });
    expect(content.textContent).toContain("1000");
    fireEvent.click(content);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Page 1")).toBeTruthy();
    expect(within(dialog).queryByText("Page 11")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(dialog).getByText("Page 11")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "PAGE 1000" } });
    expect(within(dialog).getByText("Page 1000")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Next" })).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan?.spaces[0].roots).toEqual(roots));
  });

  it("shows unassigned items first even when the other assignments span many pages", async () => {
    const matched = Array.from({ length: 40 }, (_, i) => "matched-" + i);
    fixture({
      roots: [...matched, rootC], rootTitles: { [rootC]: "Playbooks" },
      teamspaces: [{ name: "Product", slug: "product", roots: matched, memberIds: [], skippedMembers: 0 }],
    });
    open();
    expect(await screen.findByText("Unassigned selections (1)")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Destination for Playbooks" })).toBeTruthy();
    expect(screen.getAllByRole("combobox", { name: /Destination for/ })).toHaveLength(10);
  });

  it("pages the account review and keeps large grants and group memberships available on demand", async () => {
    const { run, requests } = fixture({ phase: "verification" });
    const ids = Array.from({ length: 24 }, (_, index) => "user-" + index);
    run.userLabels = Object.fromEntries(ids.map((id, index) => [id, "Member " + index]));
    run.plan = initialPlan(run);
    run.plan.users = ids.map((sourceId) => ({ sourceId, mode: "match" }));
    run.plan.groups = [{ id: "team", name: "Editorial", memberIds: ids }];
    run.plan.spaces[0].grants = ids.map((userId) => ({ userId, role: "reader" }));
    open();
    const access = await screen.findByRole("button", { name: "Access to Editorial team" });
    expect(screen.queryByText("Member 0 · Can view")).toBeNull();
    fireEvent.click(access);
    const grants = await screen.findByRole("dialog");
    expect(within(grants).getByText("Member 0 · Can view")).toBeTruthy();
    fireEvent.keyDown(grants, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Reviewed accounts/ }));
    expect(await screen.findByText("Member 0")).toBeTruthy();
    expect(screen.queryByText("Member 10")).toBeNull();
    fireEvent.click(button("Next"));
    expect(screen.getByText("Member 10")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Reviewed groups/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Members of Editorial" }));
    const group = await screen.findByRole("dialog");
    fireEvent.change(within(group).getByLabelText("Search"), { target: { value: "Member 23" } });
    expect(within(group).getByText("Member 23")).toBeTruthy();
    expect(requests.some((request) => request.action === "/apply-access")).toBe(false);
  });

  it("reviews roots, user effects and space grants before starting, then allows private finalization", async () => {
    const { run, requests } = fixture({
      defaultUsers: [{ sourceId: "alex", mode: "match" }, { sourceId: "sam", mode: "provision" }],
      userLabels: { alex: "Alex · alex@example.test", sam: "Sam · sam@example.test" },
    });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Add a destination space" }));
    fireEvent.change(screen.getAllByLabelText("Space name", { exact: false })[1], { target: { value: "Delivery" } });
    await chooseOption(screen.getByRole("combobox", { name: "Destination for Projects" }), "Delivery");
    fireEvent.click(screen.getByRole("tab", { name: "People" }));
    expect(await screen.findByText("Match exact email")).toBeTruthy();
    expect(screen.getByLabelText("Search people")).toBeTruthy();
    expect(screen.getByText("Create active member")).toBeTruthy();
    expect(screen.getByText("No account")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Activate Sam/ })).toBeNull();
    expect(screen.getByText("Existing knowledge · Can view")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Access" }));
    expect(screen.queryByRole("button", { name: "Access manifest" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Page rules" })).toBeNull();
    await chooseOption(screen.getAllByRole("combobox", { name: "Person or group" })[0], "Alex · alex@example.test");
    fireEvent.click(button("Add grant to Editorial team"));
    expect(requests.some((r) => r.action === "/update-plan" || r.action === "/start")).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: "Review" }));
    expect(button("Start migration").disabled).toBe(true);
    expect(screen.getByText("This migration skips Notion comments.")).toBeTruthy();
    expect(screen.getByText(/A row with a separate audience keeps its Base private/)).toBeTruthy();
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(button("Start migration").disabled).toBe(false));
    expect(run.plan.spaces.map((s) => [s.name, s.roots, s.grants])).toEqual([
      ["Editorial team", [rootA, rootC], [{ userId: "alex", role: "reader" }]], ["Delivery", [rootB], []],
    ]);
    expect(run.plan.users).toEqual([{ sourceId: "alex", mode: "match" }, { sourceId: "sam", mode: "provision" }]);
    expect(screen.queryByText("Reviewed page access")).toBeNull();
    expect(run.plan.pagePermissions).toEqual([]);
    await confirm("Start migration");
    expect(await screen.findByRole("heading", { name: "Verify and finish" })).toBeTruthy();
    expect(button("Apply reviewed access").disabled).toBe(false);
    await confirm("Finish privately");
    expect(await screen.findByText("Completed")).toBeTruthy();
    expect(requests.filter((r) => r.action === "/start" || r.action === "/apply-access")).toEqual([
      { action: "/start", body: { importId: id, planVersion: 2 } },
      { action: "/apply-access", body: { importId: id, planVersion: 2, keepPrivate: true } },
    ]);
  });

  it("preserves a conflicting draft until an admin explicitly reloads the newer plan", async () => {
    const { run, requests } = fixture();
    open();
    fireEvent.change(await screen.findByLabelText("Space name", { exact: false }), { target: { value: "My draft" } });
    run.plan = initialPlan(run);
    run.plan.spaces[0].name = "Other admin's plan";
    run.planVersion = 2;
    fireEvent.click(button("Save plan"));
    expect(await screen.findByRole("button", { name: "Load latest plan" })).toBeTruthy();
    expect((screen.getByLabelText("Space name", { exact: false }) as HTMLInputElement).value).toBe("My draft");
    fireEvent.click(button("Load latest plan"));
    const spaces = await screen.findByRole("region", { name: /Destination spaces/ });
    expect(within(spaces).getByText("Other admin's plan")).toBeTruthy();
    expect(within(spaces).getByText("/s/et")).toBeTruthy();
    expect(requests.filter((r) => r.action === "/update-plan")).toHaveLength(1);
  });

  it("acknowledges a limitation and requires an explicit decision for a locally edited item", async () => {
    const { items, issues, requests } = fixture({ status: "needs_attention", phase: "content", counts: [{ sourceType: "page", stage: "conflict", count: 1 }] });
    issues.push({ id: "issue", sourceId: rootA, code: "destination_changed", severity: "error", phase: "content", detail: "Handbook was edited locally.", acknowledgedAt: null });
    items.push({ id: "item", title: "Handbook", sourceId: rootA, sourceType: "page", stage: "conflict" } as ImportItem);
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Handbook was edited locally/ }));
    expect(button("Resume migration").disabled).toBe(true);
    await confirm("Acknowledge");
    expect(await screen.findByRole("button", { name: /Handbook was edited locally.*Acknowledged/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Conflicts (1)" }));
    await screen.findByText("Handbook");
    await confirm("Keep local version");
    await waitFor(() => expect(button("Resume migration").disabled).toBe(false));
    fireEvent.click(button("Resume migration"));
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(requests.find((r) => r.action === "/resolve")?.body).toEqual({ importId: id, itemId: "item", decision: "skip" });
  });

  it("accepts only explicitly reviewed memberships from an incomplete organization group", async () => {
    const { run, items } = fixture();
    run.plan = initialPlan(run);
    run.plan.users = [{ sourceId: "alex", mode: "match" }];
    run.userLabels = { alex: "Alex · alex@example.test" };
    items.push({ id: "group-item", sourceId: "contributors", title: "Contributors", sourceType: "group" } as ImportItem);
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Access" }));
    fireEvent.click(button("Notion organization groups"));
    fireEvent.click(await screen.findByRole("button", { name: "Review group Contributors" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/incomplete membership list/)).toBeTruthy();
    expect(within(dialog).getByText("Source memberships found: 2")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Add reviewed group" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan.groups).toEqual([{ id: "contributors", name: "Contributors", memberIds: [] }]));
  });

  it("preserves existing restrictions when saving space access and shows them in review", async () => {
    const { run, requests } = fixture();
    run.plan = initialPlan(run);
    run.plan.users = [{ sourceId: "alex", mode: "match" }];
    run.plan.pagePermissions = [{ pageId: rootA, access: "restricted", grants: [] }];
    run.userLabels = { alex: "Alex · alex@example.test" };
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Access" }));
    await chooseOption(await screen.findByRole("combobox", { name: "Person or group" }), "Alex · alex@example.test");
    await chooseOption(screen.getByRole("combobox", { name: "Access role" }), "Can edit");
    fireEvent.click(button("Add grant to Editorial team"));
    fireEvent.click(screen.getByRole("tab", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: /Reviewed page access/ }));
    expect(await screen.findByText("Restricted")).toBeTruthy();
    fireEvent.click(button("Save plan"));
    await waitFor(() => expect(run.plan.spaces[0].grants).toEqual([{ userId: "alex", role: "writer" }]));
    expect(run.plan.pagePermissions).toEqual([{ pageId: rootA, access: "restricted", grants: [] }]);
    expect(requests.some((r) => r.action === "/apply-access" || r.action === "/start")).toBe(false);
  });

  it("explains administrator takeover before applying the frozen access plan", async () => {
    const { run, requests } = fixture({ status: "awaiting_review", phase: "verification", actorId: "previous-admin" });
    run.plan = initialPlan(run);
    run.plan.users = [{ sourceId: "alex", mode: "match" }];
    run.plan.spaces[0].grants = [{ userId: "alex", role: "reader" }];
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Apply reviewed access" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Migration-only access is removed from former admins/)).toBeTruthy();
    expect(requests.some((r) => r.action === "/apply-access")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply reviewed access" }));
    expect(await screen.findByText("Completed")).toBeTruthy();
    expect(requests.find((r) => r.action === "/apply-access")?.body).toEqual({ importId: id, planVersion: 1, keepPrivate: false });
  });

  it("identifies the subject, target and result of a permission action in a canceled report", async () => {
    const { run, items } = fixture({ status: "canceled", phase: "permissions", connected: false });
    run.plan = initialPlan(run);
    run.userLabels = { alex: "Alex · alex@example.test" };
    items.push({ id: "access-item", sourceType: "action", sourceId: "00001", title: "spaceGrant", stage: "done",
      permissionAction: { type: "spaceGrant", userId: "alex", role: "reader", target: run.plan.spaces[0].id },
    } as ImportItem);
    items.push({ id: "row-access", sourceType: "action", sourceId: "00002", title: "pageGrant", stage: "done",
      permissionAction: { type: "pageGrant", targetType: "row_container", userId: "alex", role: "reader", target: "Tasks" },
    } as ImportItem);
    open(runPath, "owner", false);
    fireEvent.click(await screen.findByRole("tab", { name: "Inventory" }));
    expect(await screen.findByText("Alex · alex@example.test · Can view · Editorial team")).toBeTruthy();
    expect(await screen.findByText("Alex · alex@example.test · Can view · Row pages for Tasks")).toBeTruthy();
    expect(screen.getAllByText("Done")).toHaveLength(2);
  });

  it("resumes local verification without source credentials after a reviewed administrator takeover", async () => {
    const { requests } = fixture({ status: "paused", phase: "verification", actorId: "previous-admin", connected: false });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Resume migration" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Migration-only access is removed from former admins/)).toBeTruthy();
    expect(requests.some((r) => r.action === "/resume")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Resume migration" }));
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(requests.some((r) => r.action === "/connect")).toBe(false);
  });
});
