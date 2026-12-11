import { MantineProvider } from "@mantine/core";
import { EventEmitter } from "node:events";
import { type ReactNode, useState } from "react";
import { MemoryRouter } from "react-router-dom";
import type { Socket } from "socket.io-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createStore, Provider, type PrimitiveAtom } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import { socketAtom } from "@/features/websocket/atoms/socket-atom";
import { useQuerySubscription } from "@/features/websocket/use-query-subscription";
import type { ICurrentUser } from "@/features/user/types/user.types";
import api from "@/lib/api-client";
import {
  AddPagePropertyButton,
  PagePropertiesPanel,
} from "./page-properties-panel";
import type { SelectTypeOptions } from "@/ee/base/types/base.types";
import type { PageProperty } from "./page-property.types";
import { PagePropertyReport } from "./report/page-property-report";
import { refreshPropertyReports } from "./report/refresh-property-reports";

const translations = vi.hoisted(() => ({}) as Record<string, string>);

vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));
vi.mock("@/ee/base/hooks/use-viewer-date-context", () => ({
  useViewerDateContext: () => ({
    timeZone: "America/New_York",
    today: "2026-11-22",
    weekStart: 1,
  }),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    i18n: { language: "en-US" },
    t: (key: string, values: Record<string, unknown> = {}) =>
      (translations[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) =>
        String(values[name]),
      ),
  }),
}));

type ValuePatch = { values: Record<string, unknown> };
type ChoiceUpdate = { typeOptions: SelectTypeOptions };

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const read = "/pages/properties";
const user = (id: string) => ({ user: { id } }) as ICurrentUser;
const license = {
  tier: "enterprise" as const,
  cloud: false,
  features: [Feature.PAGE_PROPERTIES],
};
const fields = [
  {
    name: "Status",
    type: "status",
    value: "review",
    typeOptions: {
      choices: [{ id: "review", name: "In review", color: "blue" }],
    },
  },
  { name: "Decision date", type: "date", value: { start: "2026-12-04" } },
  { name: "Estimate", type: "number", value: 0, typeOptions: { unit: "days" } },
  { name: "Notes", type: "text", value: "Draft" },
  { name: "Approved", type: "checkbox", value: false },
  { name: "Unset", type: "text", value: null },
].map((field, i) => ({
  pageId: "one",
  id: `p${i}`,
  position: `a${i}`,
  schemaVersion: 1,
  typeOptions: {},
  ...field,
})) as PageProperty[];

const creator = {
  id: "92eb4b0e-2e7a-4c7b-a9c5-57756e304f51",
  name: "Avery Woods",
};
const pageLabels = [
  { id: "label-1", name: "release-notes" },
  { id: "label-2", name: "product" },
];
const systemFields: PageProperty[] = [
  {
    ...fields[0],
    id: "vs",
    name: "Verification status",
    type: "verificationStatus",
    value: "invalidated",
    typeOptions: {},
  },
  {
    ...fields[1],
    id: "pl",
    name: "Page labels",
    type: "pageLabels",
    value: pageLabels,
    typeOptions: {},
  },
  {
    ...fields[2],
    id: "pc",
    name: "Page creator",
    type: "pageCreator",
    value: creator,
    typeOptions: {},
  },
];

function SocketSubscription() {
  useQuerySubscription();
  return null;
}

function withProviders(children: ReactNode, env: "test" | "default" = "test") {
  return (
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <MantineProvider env={env}>
          <MemoryRouter>{children}</MemoryRouter>
        </MantineProvider>
      </QueryClientProvider>
    </Provider>
  );
}

function panel(
  pageId = "one",
  editable = false,
  env: "test" | "default" = "test",
) {
  return withProviders(
    <>
      <SocketSubscription />
      <AddPagePropertyButton pageId={pageId} />
      <PagePropertiesPanel pageId={pageId} editable={editable} />
    </>,
    env,
  );
}

function ReportDialog({ properties }: { properties: PageProperty[] }) {
  const [opened, setOpened] = useState(true);
  return (
    <PagePropertyReport
      pageId="one"
      spaceId="space"
      properties={properties}
      opened={opened}
      onClose={() => setOpened(false)}
    />
  );
}

function mockField(field: PageProperty) {
  vi.mocked(api.post).mockImplementation(async (url, body) => {
    if (url === read) return { data: [field] };
    return {
      data: {
        ...field,
        ...(body as Partial<PageProperty>),
        schemaVersion: field.schemaVersion + 1,
      },
    };
  });
}

async function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  for (const key of Object.keys(translations)) delete translations[key];
  window.localStorage.clear();
  Element.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  store = createStore();
  store.set(currentUserAtom, user("alice"));
  store.set(entitlementAtom, license);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api.post).mockReset().mockResolvedValue({ data: fields });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});

describe("page properties", () => {
  it.each(systemFields)(
    "adds the $name system property without writing its value or a translated name",
    async (field) => {
      const localized = `Translated ${field.name}`;
      translations[field.name] = localized;
      let stored: PageProperty[] = [];
      vi.mocked(api.post).mockImplementation(async (url) => {
        if (url === read) return { data: stored };
        if (url === read + "/create") {
          stored = [field];
          return { data: field };
        }
        throw new Error("Unexpected write");
      });
      render(panel("one", true));
      fireEvent.click(
        await screen.findByRole("button", { name: "Add property" }),
      );
      fireEvent.change(screen.getByLabelText("Name"), {
        target: { value: "Custom draft" },
      });
      await choose("Type", localized);
      expect(screen.getByLabelText("Name")).toHaveProperty("readOnly", true);
      expect(screen.getByLabelText("Name")).toHaveProperty("value", localized);
      fireEvent.click(screen.getByRole("button", { name: "Create property" }));
      await screen.findByRole("button", {
        name: `Remove property ${localized}`,
      });
      expect(api.post).toHaveBeenCalledWith(read + "/create", {
        pageId: "one",
        type: field.type,
      });
      expect(screen.queryByRole("button", { name: /Edit value/ })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Add property" }));
      fireEvent.click(screen.getByRole("combobox", { name: "Type" }));
      await screen.findByRole("option", { name: "Text" });
      expect(screen.queryByRole("option", { name: localized })).toBeNull();
      expect(
        vi.mocked(api.post).mock.calls.filter(([url]) => url !== read),
      ).toHaveLength(1);
    },
  );

  it("keeps system properties out of custom type conversions and detects canonical name conflicts", async () => {
    mockField({ ...fields[3], name: "Page labels" });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Page labels" }),
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Type" }));
    await screen.findByRole("option", { name: "Text" });
    for (const field of systemFields) {
      expect(screen.queryByRole("option", { name: field.name })).toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    translations["Page labels"] = "Translated labels";
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    await choose("Type", "Translated labels");
    expect(
      screen.getByRole("button", { name: "Create property" }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByText("A property with this name already exists"),
    ).toBeTruthy();
  });

  it("shows live system values as read-only fields and removes only the selected definition", async () => {
    let stored = systemFields;
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: stored };
      if (url === read + "/delete") {
        stored = stored.filter((field) => field.id !== "pl");
        return { data: null };
      }
      throw new Error("Unexpected write");
    });
    render(panel("one", true));
    expect(await screen.findByText("Unverified changes")).toBeTruthy();
    expect(screen.getByText("release-notes")).toBeTruthy();
    expect(screen.getByText("product")).toBeTruthy();
    expect(screen.getByText("Avery Woods")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Edit value|Remove label / }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Reorder Page labels" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove property Page labels" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Remove property",
    });
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect(within(dialog).queryByText(/and its value/)).toBeNull();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Remove property" }),
    );
    await waitFor(() => expect(screen.queryByText("release-notes")).toBeNull());
    expect(
      vi.mocked(api.post).mock.calls.filter(([url]) => url !== read),
    ).toEqual([
      [
        read + "/delete",
        { pageId: "one", propertyId: "pl", expectedSchemaVersion: 1 },
      ],
    ]);
  });

  it("distinguishes empty system values from populated values in the panel preview", async () => {
    const empty = ["none", [], null];
    vi.mocked(api.post).mockResolvedValue({
      data: systemFields.map((field, i) => ({ ...field, value: empty[i] })),
    });
    render(panel("one"));
    expect(await screen.findByText("No verification")).toBeTruthy();
    expect(screen.getByText("No labels yet")).toBeTruthy();
    expect(screen.getByText("No creator recorded")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Properties 3" }));
    expect(screen.queryByText("No verification")).toBeNull();
    expect(screen.queryByText("No labels yet")).toBeNull();
    expect(screen.queryByText("No creator recorded")).toBeNull();
  });

  it.each([
    { column: 0, display: "Unverified changes", operator: "eq", value: "none" },
    {
      column: 1,
      display: "release-notes",
      operator: "contains",
      value: "release-notes",
    },
    { column: 2, display: "Avery Woods", operator: "eq", value: creator.id },
  ])(
    "renders, filters and sorts the system report column with value $display",
    async ({ column, display, operator, value }) => {
      const field = systemFields[column];
      const localized = `Translated ${field.name}`;
      translations[field.name] = localized;
      translations["No verification"] = "Translated no verification";
      vi.mocked(api.post).mockImplementation(async (url) => {
        if (url === "/labels") return { data: { items: pageLabels } };
        if (url === "/search/suggest") return { data: { users: [creator] } };
        return {
          data: {
            items: [
              {
                id: "other-page",
                slugId: "other",
                title: "Release notes",
                spaceSlug: "product",
                spaceName: "Product",
                properties: [{ ...field, column: 0 }],
              },
            ],
            nextCursor: null,
          },
        };
      });
      render(withProviders(<ReportDialog properties={[field]} />));
      const report = within(
        await screen.findByRole("dialog", { name: "Property report" }),
      );
      expect(
        await report.findByRole("columnheader", { name: localized }),
      ).toBeTruthy();
      expect(report.getByText(display)).toBeTruthy();
      fireEvent.click(report.getByRole("button", { name: "Configure report" }));
      fireEvent.click(report.getByRole("button", { name: "Add filter" }));
      await choose("Filter operator", "Is not empty");
      expect(
        report.queryByRole("combobox", { name: "Filter value" }),
      ).toBeNull();
      expect(report.queryByRole("button", { name: "Filter value" })).toBeNull();
      expect(report.getByRole("button", { name: "Apply" })).toHaveProperty(
        "disabled",
        false,
      );
      await choose("Filter operator", operator === "eq" ? "Is" : "Contains");
      if (column === 0) {
        await choose("Filter value", "Translated no verification");
      } else if (column === 1) {
        fireEvent.change(
          report.getByRole("combobox", { name: "Filter value" }),
          {
            target: { value: " Release Notes " },
          },
        );
      } else {
        fireEvent.click(report.getByRole("button", { name: "Filter value" }));
        fireEvent.click(
          await screen.findByRole("menuitemradio", { name: /Avery Woods/ }),
        );
      }
      await choose("Sort by", localized);
      fireEvent.click(report.getByRole("button", { name: "Apply" }));
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith(
          read + "/report",
          expect.objectContaining({
            fields: [{ name: field.name, type: field.type }],
            filters: [{ field: 0, operator, value }],
            sort: { field: 0, direction: "asc" },
          }),
          expect.anything(),
        ),
      );
      if (field.type === "pageCreator") {
        fireEvent.click(
          report.getByRole("button", { name: "Configure report" }),
        );
        const trigger = report.getByRole("button", { name: "Filter value" });
        expect(trigger.textContent).toContain("Avery Woods");
        fireEvent.click(trigger);
        fireEvent.click(
          await screen.findByRole("menuitemradio", { name: "Anyone" }),
        );
        expect(
          report.queryByRole("combobox", { name: "Filter property" }),
        ).toBeNull();
        expect(report.getByRole("button", { name: "Apply" })).toHaveProperty(
          "disabled",
          false,
        );
      }
    },
  );

  it("coalesces changes during a report read and runs a trailing fresh query", async () => {
    let finish!: () => void;
    const requests = vi
      .spyOn(client, "invalidateQueries")
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const pending = refreshPropertyReports(client);
    await Promise.all(
      Array.from({ length: 12 }, () => refreshPropertyReports(client)),
    );
    expect(requests).toHaveBeenCalledTimes(1);
    finish();
    await pending;
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it("removes the current value and open definition while access is being checked", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finishRead!: () => void;
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: fields })
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRead = () => resolve({ data: fields });
          }),
      );
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Notes" }),
    );
    expect(await screen.findByDisplayValue("Notes")).toBeTruthy();
    act(() => {
      socket.emit("message", { operation: "accessChanged" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Draft")).toBeNull();
    await act(async () => finishRead());
    expect(await screen.findByText("Draft")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends the value seen when typing began even after a remote update", async () => {
    let stored = fields;
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: stored };
      throw new Error("Property value changed");
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    const input = screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(input, { target: { value: "Local draft" } });
    stored = fields.map((field) =>
      field.id === "p3" ? { ...field, value: "Remote edit" } : field,
    );
    act(() => {
      client.setQueryData(["page-properties", "alice", "one"], stored);
    });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/values/update", {
        pageId: "one",
        values: { p3: "Local draft" },
        expectedValues: { p3: "Draft" },
        expectedSchemaVersions: { p3: 1 },
      }),
    );
    expect(await screen.findByText("Remote edit")).toBeTruthy();
    fireEvent.click(
      await screen.findByRole("button", { name: "Unsaved edit" }),
    );
    expect(await screen.findByDisplayValue("Local draft")).toBeTruthy();
  });

  it("keeps the filter and sort tied to the selected column after an earlier field is deleted", async () => {
    const columns = [fields[3], fields[2], fields[4]];
    vi.mocked(api.post).mockResolvedValue({
      data: { items: [], nextCursor: null },
    });
    const view = render(withProviders(<ReportDialog properties={columns} />));
    fireEvent.click(
      await screen.findByRole("button", { name: "Configure report" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    await choose("Filter property", "Estimate");
    await choose("Filter operator", "Is empty");
    await choose("Sort by", "Estimate");
    view.rerender(
      withProviders(<ReportDialog properties={columns.slice(1)} />),
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        read + "/report",
        expect.objectContaining({
          fields: [
            { name: "Estimate", type: "number" },
            { name: "Approved", type: "checkbox" },
          ],
          filters: [expect.objectContaining({ field: 0, operator: "empty" })],
          sort: { field: 0, direction: "asc" },
        }),
        expect.anything(),
      ),
    );
  });

  it("keeps an empty page clear before creating its first field and after deleting its last", async () => {
    const field = { ...fields[3], name: "Reviewer", value: null };
    let stored: PageProperty[] = [];
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: stored };
      if (url === read + "/create") {
        stored = [field];
        return { data: field };
      }
      stored = [];
      return { data: null };
    });
    const view = render(panel("one", true));
    const section = () => screen.queryByRole("region", { name: "Properties" });
    const add = await screen.findByRole("button", { name: "Add property" });
    expect(section()).toBeNull();
    fireEvent.click(add);
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: field.name },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create property" }));
    const edit = await screen.findByRole("button", {
      name: "Edit property Reviewer",
    });
    expect(section()?.contains(edit)).toBe(true);
    const addNext = screen.getByRole("button", { name: "Add property" });
    expect(section()?.contains(addNext)).toBe(true);
    expect(
      screen.queryByRole("button", { name: "Property actions" }),
    ).toBeNull();
    fireEvent.click(addNext);
    const dialog = await screen.findByRole("dialog", { name: "Add property" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    const disclosure = screen.getByRole("button", { name: "Properties 1" });
    fireEvent.click(disclosure);
    expect(screen.queryByRole("button", { name: "Add property" })).toBeNull();
    fireEvent.click(disclosure);
    expect(screen.getByRole("button", { name: "Add property" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Edit property Reviewer" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete property" }));
    await waitFor(() => expect(section()).toBeNull());

    expect(screen.getByRole("button", { name: "Add property" })).toBeTruthy();
    view.rerender(panel("one", false));
    expect(screen.queryByRole("button", { name: "Add property" })).toBeNull();
  });

  it("keeps the type list in the private dialog and outside its scrolling form", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: [] });
    render(panel("one", true, "default"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add property" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Add property" });
    const name = screen.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Contact" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Type" }));
    const option = await screen.findByText("Email");
    expect(dialog.contains(option)).toBe(true);
    expect(option.closest(".print-hide")).toBeTruthy();
    const body = document.getElementById(
      dialog.getAttribute("aria-describedby")!,
    );
    expect(body?.contains(name)).toBe(true);
    expect(body?.contains(option)).toBe(false);
    fireEvent.click(option);
    expect(screen.getByDisplayValue("Contact")).toBe(name);
    expect(screen.getByDisplayValue("Email")).toBe(
      screen.getByRole("combobox", { name: "Type" }),
    );
  });

  it.each([
    ["access changes", { operation: "accessChanged" }],
    [
      "another page's labels change",
      {
        operation: "invalidate",
        entity: ["page-labels"],
        id: "other-page",
        spaceId: "space",
      },
    ],
    [
      "a reported page becomes a Base",
      {
        operation: "updateOne",
        entity: ["pages"],
        id: "other-page",
        spaceId: "space",
        payload: { isBase: true, slugId: "evaluation" },
      },
    ],
  ])("clears stale report rows when %s", async (_change, event) => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    const row = {
      id: "other-page",
      title: "Private evaluation",
      slugId: "evaluation",
      spaceName: "Engineering",
      spaceSlug: "engineering",
      isBase: false,
      properties: [{ ...fields[3], column: 0, value: "Sensitive notes" }],
    };
    let finishRead: () => void;
    const reports = vi
      .fn()
      .mockResolvedValueOnce({ data: { items: [row], nextCursor: null } })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRead = () =>
              resolve({ data: { items: [], nextCursor: null } });
          }),
      );
    vi.mocked(api.post).mockImplementation(reports);
    render(withProviders(<ReportDialog properties={[fields[3]]} />));
    expect(await screen.findByRole("link", { name: row.title })).toBeTruthy();
    expect(screen.getByText("Sensitive notes")).toBeTruthy();

    act(() => {
      socket.emit("message", event);
    });
    await waitFor(() => expect(reports).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: row.title })).toBeNull();
    expect(screen.queryByText("Sensitive notes")).toBeNull();
    await act(async () => finishRead());
    expect(await screen.findByText("No pages match this report.")).toBeTruthy();
  });

  it("cancels an outstanding report read when the dialog closes", async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(api.post).mockImplementation(async (_url, _body, config) => {
      signal = config?.signal as AbortSignal;
      return new Promise(() => {});
    });
    render(withProviders(<ReportDialog properties={fields} />));
    await waitFor(() => expect(signal?.aborted).toBe(false));
    expect(api.post).toHaveBeenCalledWith(
      "/pages/properties/report",
      expect.any(Object),
      { signal },
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(signal?.aborted).toBe(true));
  });

  it("only fetches for an entitled, signed-in account and keeps view-only fields static", async () => {
    store.set(entitlementAtom, { ...license, features: [] });
    render(panel());
    expect(api.post).not.toHaveBeenCalled();
    act(() => {
      store.set(currentUserAtom, null);
      store.set(entitlementAtom, license);
    });
    expect(api.post).not.toHaveBeenCalled();
    act(() => store.set(currentUserAtom, user("alice")));
    expect(await screen.findByText("In review")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /Add property|Edit property|Reorder |Edit value/,
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Property actions" }),
    ).toBeNull();
    expect(vi.mocked(api.post).mock.calls.every(([url]) => url === read)).toBe(
      true,
    );
  });

  it("previews three populated values and remembers collapse across pages for one person", async () => {
    const view = render(panel());
    expect(await screen.findByText("· in 12 days")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Properties 6/ }));
    expect(screen.getByText("In review")).toBeTruthy();
    expect(screen.getByText("Dec 4, 2026")).toBeTruthy();
    expect(screen.getByText("0 days")).toBeTruthy();
    expect(screen.getByText("+2 more")).toBeTruthy();
    expect(screen.queryByText("Draft")).toBeNull();
    view.rerender(panel("two"));
    expect(await screen.findByText("+2 more")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /Properties 6/ })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    act(() => store.set(currentUserAtom, user("bob")));
    expect(await screen.findByText("Draft")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /Properties 6/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("moves a field with the keyboard and saves one edited value without touching other fields", async () => {
    let stored = fields;
    vi.mocked(api.post).mockImplementation(async (url, payload) => {
      if (url === read) return { data: stored };
      if (url === read + "/reorder") {
        const { propertyId, position } = payload as {
          propertyId: string;
          position: string;
        };
        stored = stored
          .map((p) =>
            p.id === propertyId
              ? { ...p, position, schemaVersion: p.schemaVersion + 1 }
              : p,
          )
          .sort((a, b) =>
            a.position < b.position ? -1 : a.position > b.position ? 1 : 0,
          );
        return { data: null };
      }
      const updated = {
        ...fields[3],
        value: (payload as ValuePatch).values.p3,
      };
      stored = stored.map((property) =>
        property.id === updated.id ? updated : property,
      );
      return { data: [updated] };
    });
    render(panel("one", true));
    fireEvent.keyDown(
      await screen.findByRole("button", { name: "Reorder Estimate" }),
      { key: "ArrowUp" },
    );
    await waitFor(() =>
      expect(screen.getAllByRole("term")[1].textContent).toBe("Estimate"),
    );
    expect(vi.mocked(api.post).mock.calls[1]).toEqual([
      read + "/reorder",
      { pageId: "one", propertyId: "p2", position: expect.any(String) },
    ]);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit value for Notes" }),
    );
    const input = screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(input, { target: { value: "Revised" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/values/update", {
        pageId: "one",
        values: { p3: "Revised" },
        expectedValues: { p3: "Draft" },
        expectedSchemaVersions: { p3: 1 },
      }),
    );
    expect(await screen.findByText("Revised")).toBeTruthy();
    expect(screen.getByText("In review")).toBeTruthy();
  });

  it("saves a new option on the page definition before selecting its stable ID", async () => {
    let field: PageProperty = {
      ...fields[0],
      name: "Area",
      type: "select",
      value: null,
      typeOptions: { choices: [], choiceOrder: [] },
    };
    vi.mocked(api.post).mockImplementation(async (url, payload) => {
      if (url === read) return { data: [field] };
      if (url === read + "/update") {
        field = {
          ...field,
          typeOptions: (payload as ChoiceUpdate).typeOptions,
          schemaVersion: field.schemaVersion + 1,
        };
        return { data: field };
      }
      field = { ...field, value: (payload as ValuePatch).values[field.id] };
      return { data: [field] };
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Area" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search options for Area",
    });
    fireEvent.change(search, { target: { value: "Docs" } });
    fireEvent.click(
      await screen.findByRole("option", { name: /Add option.*Docs/ }),
    );
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
    expect(screen.getByText("Docs")).toBeTruthy();
    const writes = vi
      .mocked(api.post)
      .mock.calls.filter(([url]) => url !== read);
    const choice = (writes[0][1] as ChoiceUpdate).typeOptions.choices[0];
    expect(choice).toMatchObject({
      name: "Docs",
      id: expect.any(String),
      color: expect.any(String),
    });
    expect(writes.map(([url]) => url)).toEqual([
      read + "/update",
      read + "/values/update",
    ]);
    expect(writes[0][1]).toMatchObject({ expectedSchemaVersion: 1 });
    expect(writes[1][1]).toEqual({
      pageId: "one",
      values: { [field.id]: choice.id },
      expectedValues: { [field.id]: null },
      expectedSchemaVersions: { [field.id]: field.schemaVersion },
    });
  });

  it("uses the saved definition for the next option in the same multi-select picker", async () => {
    let field: PageProperty = {
      ...fields[0],
      name: "Areas",
      type: "multiSelect",
      schemaVersion: 3,
      value: null,
      typeOptions: { choices: [], choiceOrder: [] },
    };
    vi.mocked(api.post).mockImplementation(async (url, body) => {
      if (url === read) return { data: [field] };
      if (url === read + "/update") {
        field = {
          ...field,
          typeOptions: (body as ChoiceUpdate).typeOptions,
          schemaVersion: field.schemaVersion + 1,
        };
        return { data: field };
      }
      const changes = (
        body as { selectionChanges: Record<string, Record<string, boolean>> }
      ).selectionChanges[field.id];
      const selected = new Set(Array.isArray(field.value) ? field.value : []);
      for (const [id, add] of Object.entries(changes)) {
        if (add) selected.add(id);
        else selected.delete(id);
      }
      field = { ...field, value: [...selected] };
      return { data: [field] };
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Areas" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search options for Areas",
    });
    for (const name of ["Docs", "Support"]) {
      fireEvent.change(search, { target: { value: name } });
      fireEvent.click(
        await screen.findByRole("option", {
          name: new RegExp(`Add option.*${name}`),
        }),
      );
      expect(
        await screen.findByRole("button", { name: `Remove ${name}` }),
      ).toBeTruthy();
    }
    const [first, second] = vi
      .mocked(api.post)
      .mock.calls.filter(([url]) => url === read + "/update");
    expect(first[1]).toMatchObject({ expectedSchemaVersion: 3 });
    expect(second[1]).toMatchObject({
      expectedSchemaVersion: 4,
      typeOptions: {
        choices: [
          (first[1] as ChoiceUpdate).typeOptions.choices[0],
          expect.objectContaining({ name: "Support" }),
        ],
      },
    });
    expect(field.value).toEqual(
      (second[1] as ChoiceUpdate).typeOptions.choiceOrder,
    );
  });

  it("clears stored number options and uses the version from when the editor opened", async () => {
    const field = {
      ...fields[2],
      schemaVersion: 3,
      typeOptions: { precision: 2, defaultValue: 4, unit: "days" },
    };
    mockField(field);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Estimate" }),
    );
    await choose("Decimal places", "Default");
    fireEvent.change(screen.getByLabelText("Default value"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "" } });
    act(() =>
      client.setQueryData(
        ["page-properties", "alice", "one"],
        [{ ...field, schemaVersion: 4 }],
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/update", {
        pageId: "one",
        propertyId: field.id,
        expectedSchemaVersion: 3,
        typeOptions: { precision: null, defaultValue: null, unit: null },
      }),
    );
  });

  it("keeps option IDs and colors when changing a select to a multi-select", async () => {
    const choice = { id: "opt000000001", name: "Docs", color: "green" };
    const field: PageProperty = {
      ...fields[0],
      name: "Area",
      type: "select",
      schemaVersion: 2,
      value: choice.id,
      typeOptions: { choices: [choice], choiceOrder: [choice.id] },
    };
    mockField(field);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Area" }),
    );
    await choose("Type", "Text");
    await choose("Type", "Multi-select");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        read + "/update",
        expect.objectContaining({
          type: "multiSelect",
          expectedSchemaVersion: 2,
          typeOptions: expect.objectContaining({
            choices: [choice],
            choiceOrder: [choice.id],
          }),
        }),
      ),
    );
  });

  it("keeps a cancelled date edit and confirms time removal in the viewer's timezone", async () => {
    const field: PageProperty = {
      ...fields[1],
      typeOptions: { includeTime: true },
      value: { start: "2026-11-12T01:00:00.000Z" },
    };
    mockField(field);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Edit property Decision date",
      }),
    );
    fireEvent.click(screen.getByRole("switch", { name: "Include time" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Remove time from Decision date?"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "The date keeps its day in your time zone and loses the time.",
      ),
    ).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("switch", { name: "Include time" })).toHaveProperty(
      "checked",
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove time" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/update", {
        pageId: "one",
        propertyId: field.id,
        expectedSchemaVersion: 1,
        typeOptions: { includeTime: false },
        timeZone: "America/New_York",
      }),
    );
  });

  it("waits for confirmation before applying a lossy type change", async () => {
    mockField(fields[3]);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Notes" }),
    );
    await choose("Type", "Number");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Change type to Number?")).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        read + "/update",
        expect.objectContaining({ type: "number" }),
      ),
    );
  });

  it("keeps the opened choice version after a refetch and skips the value write on conflict", async () => {
    const field: PageProperty = {
      ...fields[0],
      name: "Area",
      type: "select",
      schemaVersion: 2,
      value: null,
      typeOptions: { choices: [], choiceOrder: [] },
    };
    let stored = field;
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: [stored] };
      throw new Error("The property changed");
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Area" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search options for Area",
    });
    fireEvent.change(search, { target: { value: "Docs" } });
    stored = {
      ...field,
      schemaVersion: 3,
      typeOptions: {
        choices: [{ id: "opt000000001", name: "Support", color: "red" }],
        choiceOrder: ["opt000000001"],
      },
    };
    await act(() =>
      client.refetchQueries({ queryKey: ["page-properties", "alice", "one"] }),
    );
    fireEvent.click(
      await screen.findByRole("option", { name: /Add option.*Docs/ }),
    );
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        read + "/update",
        expect.objectContaining({
          expectedSchemaVersion: 2,
          typeOptions: expect.objectContaining({
            choices: [expect.objectContaining({ name: "Docs" })],
          }),
        }),
      ),
    );
    expect(
      vi
        .mocked(api.post)
        .mock.calls.some(([url]) => url === read + "/values/update"),
    ).toBe(false);
  });
});
