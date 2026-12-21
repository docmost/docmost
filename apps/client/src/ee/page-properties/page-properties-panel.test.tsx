import { MantineProvider } from "@mantine/core";
import { EventEmitter } from "node:events";
import type { ReactNode } from "react";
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
const listResult = (properties: PageProperty[], canEdit = true) => ({
  properties,
  permissions: { canEdit },
});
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

function mockField(field: PageProperty) {
  vi.mocked(api.post).mockImplementation(async (url, body) => {
    if (url === read) return { data: listResult([field]) };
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
  vi.mocked(api.post)
    .mockReset()
    .mockResolvedValue({ data: listResult(fields) });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});

describe("page properties", () => {
  const people = [
    { ...creator, avatarUrl: null },
    {
      id: "32b0836c-25b6-45ad-9408-31fc3e8c4edd",
      name: "Alex Chen",
      avatarUrl: null,
    },
  ];

  it("creates a single Person by default and can opt in to multiple people", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: listResult([]) });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add property" }),
    );
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Reviewers" },
    });
    await choose("Type", "Person");
    const checkbox = screen.getByRole("checkbox", {
      name: "Allow multiple people",
    });
    expect(checkbox).toHaveProperty("checked", false);
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Create property" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/create", {
        pageId: "one",
        name: "Reviewers",
        type: "person",
        typeOptions: { allowMultiple: true },
      }),
    );
  });

  it.each([false, true])(
    "picks, displays and removes people (multiple: %s)",
    async (multiple) => {
      const [a, b] = people;
      const field: PageProperty = {
        ...fields[0],
        name: "Reviewer",
        type: "person",
        typeOptions: { allowMultiple: multiple },
        value: multiple ? [a.id] : a.id,
        people: [a],
      };
      const responses = multiple ? [[a.id, b.id], [a.id]] : [b.id, null];
      vi.mocked(api.post).mockImplementation(async (url) => {
        if (url === read) return { data: listResult([field]) };
        if (url === "/search/suggest") return { data: { users: people } };
        return { data: [{ ...field, value: responses.shift(), people }] };
      });
      render(panel("one", true));
      const trigger = await screen.findByRole("button", {
        name: "Edit value for Reviewer",
      });
      expect(trigger.textContent).toContain(a.name);
      fireEvent.click(trigger);
      const options = await screen.findByRole("listbox");
      expect(within(options).queryByText(a.name)).toBeNull();
      fireEvent.click(await within(options).findByText(b.name));
      await waitFor(() => expect(trigger.textContent).toContain(b.name));
      if (multiple) {
        expect(trigger.textContent).toContain(a.name);
        expect(api.post).toHaveBeenCalledWith(read + "/values/update", {
          pageId: "one",
          expectedSchemaVersions: { p0: 1 },
          selectionChanges: { p0: { [b.id]: true } },
        });
      } else {
        expect(trigger.textContent).not.toContain(a.name);
        expect(screen.queryByRole("listbox")).toBeNull();
        expect(api.post).toHaveBeenCalledWith(read + "/values/update", {
          pageId: "one",
          expectedSchemaVersions: { p0: 1 },
          values: { p0: b.id },
          expectedValues: { p0: a.id },
        });
        fireEvent.click(trigger);
      }
      fireEvent.click(
        await screen.findByRole("button", { name: "Remove Alex Chen" }),
      );
      await waitFor(() =>
        expect(trigger.textContent).toContain(multiple ? a.name : "No value"),
      );
      expect(trigger.textContent).not.toContain(b.name);
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith(read + "/values/update", {
          pageId: "one",
          expectedSchemaVersions: { p0: 1 },
          ...(multiple
            ? { selectionChanges: { p0: { [b.id]: false } } }
            : { values: { p0: null }, expectedValues: { p0: b.id } }),
        }),
      );
    },
  );

  it("keeps multiple people until the extra selections have been removed", async () => {
    mockField({
      ...fields[0],
      type: "person",
      name: "Owners",
      value: people.map((p) => p.id),
      typeOptions: { allowMultiple: true },
      people,
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Owners" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Allow multiple people" }),
    ).toHaveProperty("disabled", true);
  });

  it("closes an open picker if another editor switches it to single selection", async () => {
    const field: PageProperty = {
      ...fields[0],
      type: "person",
      name: "Owner",
      value: [creator.id],
      typeOptions: { allowMultiple: true },
      people: [people[0]],
    };
    mockField(field);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Owner" }),
    );
    await screen.findByRole("listbox");
    act(() => {
      client.setQueryData(
        ["page-properties", "alice", "one"],
        listResult([
          {
            ...field,
            value: creator.id,
            schemaVersion: 2,
            typeOptions: { allowMultiple: false },
          },
        ]),
      );
    });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(screen.getByText(creator.name)).toBeTruthy();
  });

  it("distinguishes an unnamed member from a deleted person in the panel and picker", async () => {
    const unnamed = { ...people[0], name: null };
    const field: PageProperty = {
      ...fields[0],
      type: "person",
      name: "Owner",
      value: unnamed.id,
      people: [unnamed],
      typeOptions: { allowMultiple: false },
    };
    mockField(field);
    render(panel("one", true));
    const trigger = await screen.findByRole("button", {
      name: "Edit value for Owner",
    });
    expect(trigger.textContent).toContain("Unknown");
    fireEvent.click(trigger);
    expect(
      await screen.findByRole("button", { name: "Remove Unknown" }),
    ).toBeTruthy();
    expect(screen.queryByText("Deleted user")).toBeNull();
  });

  it("prints current names and a fallback for a deleted person without exposing IDs", async () => {
    const field: PageProperty = {
      ...fields[0],
      name: "Reviewers",
      type: "person",
      value: people.map((p) => p.id),
      typeOptions: { allowMultiple: true },
      people: [people[1]],
    };
    vi.mocked(api.post).mockResolvedValue({ data: listResult([field], false) });
    const { container } = render(panel("one", true));
    await screen.findByText("Alex Chen");
    expect(screen.queryByRole("button", { name: /Edit value/ })).toBeNull();
    fireEvent(window, new Event("beforeprint"));
    const printed = container.querySelector("dl");
    expect(printed.textContent).toContain("Deleted user");
    expect(printed.textContent).toContain(people[1].name);
    expect(printed.textContent).not.toContain(people[0].id);
  });

  it("prints all saved fields in order even when the panel is collapsed", async () => {
    const saved = [...fields, ...systemFields];
    vi.mocked(api.post).mockResolvedValue({ data: listResult(saved) });
    const { container } = render(panel("one", false));
    const toggle = await screen.findByRole("button", { name: "Properties 9" });
    fireEvent.click(toggle);
    expect(container.querySelector("dl")).toBeNull();
    fireEvent(window, new Event("beforeprint"));
    const printed = container.querySelector("dl");
    expect(
      [...printed.querySelectorAll("dt")].map((term) => term.textContent),
    ).toEqual(saved.map((field) => field.name));
    expect(printed.textContent).toContain("0 days");
    expect(printed.textContent).toContain("No value");
    expect(printed.textContent).toContain("In review");
    expect(printed.textContent).toContain("release-notes");
    expect(printed.textContent).toContain(creator.name);
    expect(printed.querySelector("input, button, textarea")).toBeNull();
    fireEvent(window, new Event("afterprint"));
    expect(container.querySelector("dl")).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("omits unacknowledged changes and does not disturb the edit when printing", async () => {
    let finish!: () => void;
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult([fields[3]]) })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({ data: [{ ...fields[3], value: "Editing" }] });
          }),
      );
    const { container } = render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    const input = screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(input, { target: { value: "Editing" } });
    await waitFor(() => expect(finish).toBeDefined(), { timeout: 2500 });
    fireEvent(window, new Event("beforeprint"));
    const printed = container.querySelector("dl[aria-label='Properties']");
    expect(printed.querySelector("dd").textContent).toBe("Draft");
    expect(printed.querySelector("button, input, textarea")).toBeNull();
    fireEvent(window, new Event("afterprint"));
    expect(input).toHaveProperty("value", "Editing");
    await act(async () => finish());
    await waitFor(() => expect(client.isMutating()).toBe(0));
    fireEvent(window, new Event("beforeprint"));
    expect(
      container.querySelector("dl[aria-label='Properties'] dd").textContent,
    ).toBe("Editing");
    fireEvent(window, new Event("afterprint"));
  });

  it.each(systemFields)(
    "adds the $name system property without writing its value or a translated name",
    async (field) => {
      const localized = `Translated ${field.name}`;
      translations[field.name] = localized;
      let stored: PageProperty[] = [];
      vi.mocked(api.post).mockImplementation(async (url) => {
        if (url === read) return { data: listResult(stored) };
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
      if (url === read) return { data: listResult(stored) };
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
        {
          pageId: "one",
          propertyId: "pl",
          expectedSchemaVersion: 1,
          expectedValue: null,
        },
      ],
    ]);
  });

  it("distinguishes empty system values from populated values in the panel preview", async () => {
    const empty = ["none", [], null];
    vi.mocked(api.post).mockResolvedValue({
      data: listResult(
        systemFields.map((field, i) => ({ ...field, value: empty[i] })),
      ),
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

  it("removes the current value and open definition while access is being checked", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finishRead!: () => void;
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult(fields) })
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRead = () => resolve({ data: listResult(fields) });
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

  it.each([1e-7, 1e21, 123.45])(
    "leaves %s untouched after focus and blur",
    async (value) => {
      mockField({ ...fields[2], value });
      render(panel("one", true));
      fireEvent.click(
        await screen.findByRole("button", { name: "Edit value for Estimate" }),
      );
      const editor = screen.getByRole("textbox", { name: "Estimate" });
      expect(editor).toHaveProperty("value", String(value));
      await act(async () => {
        fireEvent.blur(editor);
      });
      expect(api.post).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["type", "paste"])(
    "retains exponents on %s and ignores incomplete drafts",
    async (operation) => {
      const field = fields[2];
      vi.mocked(api.post)
        .mockResolvedValueOnce({ data: listResult([field]) })
        .mockResolvedValueOnce({ data: [{ ...field, value: 1e-7 }] });
      render(panel("one", true));
      const open = async () => {
        fireEvent.click(
          await screen.findByRole("button", {
            name: "Edit value for Estimate",
          }),
        );
        return screen.getByRole<HTMLInputElement>("textbox", {
          name: "Estimate",
        });
      };
      const invalid = await open();
      fireEvent.change(invalid, { target: { value: "1e-" } });
      fireEvent.blur(invalid);
      const input = await open();
      if (operation === "paste") {
        input.select();
        fireEvent.paste(input, { clipboardData: { getData: () => "1e-7" } });
      } else {
        for (const value of ["1", "1e", "1e-", "1e-7"]) {
          fireEvent.change(input, { target: { value } });
          expect(input.value).toBe(value);
        }
      }
      fireEvent.blur(input);
      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
      expect(vi.mocked(api.post).mock.calls[1]).toEqual([
        read + "/values/update",
        expect.objectContaining({
          values: { p2: 1e-7 },
          expectedValues: { p2: 0 },
        }),
      ]);
    },
  );

  it("keeps an autosave conflict recoverable when the response arrives after blur", async () => {
    let rejectSave!: (reason: Error) => void;
    const pending = new Promise<never>((_, reject) => {
      rejectSave = reject;
    });
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult([fields[3]]) })
      .mockImplementationOnce(() => pending)
      .mockResolvedValue({
        data: listResult([{ ...fields[3], value: "Remote text" }]),
      });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    const editor = screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(editor, { target: { value: "Local text" } });
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2), {
      timeout: 2500,
    });
    fireEvent.blur(editor);
    await act(async () => {
      rejectSave(
        Object.assign(new Error("Conflict"), {
          isAxiosError: true,
          response: { status: 409 },
        }),
      );
    });
    expect(await screen.findByText("Remote text")).toBeTruthy();
    fireEvent.click(
      await screen.findByRole("button", { name: "Unsaved edit" }),
    );
    expect(await screen.findByDisplayValue("Local text")).toBeTruthy();
  });

  it("retains a text draft for recovery when the field becomes a checkbox", async () => {
    mockField(fields[3]);
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), {
      target: { value: "Local text" },
    });
    act(() => {
      client.setQueryData(
        ["page-properties", "alice", "one"],
        listResult([
          { ...fields[3], type: "checkbox", value: false, schemaVersion: 2 },
        ]),
      );
    });
    expect(
      await screen.findByRole("checkbox", { name: "Edit value for Notes" }),
    ).toBeTruthy();
    fireEvent.click(
      await screen.findByRole("button", { name: "Unsaved edit" }),
    );
    expect(await screen.findByDisplayValue("Local text")).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("sends the value seen when typing began even after a remote update", async () => {
    let stored = fields;
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: listResult(stored) };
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
      client.setQueryData(
        ["page-properties", "alice", "one"],
        listResult(stored),
      );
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

  it("keeps an empty page clear before creating its first field and after deleting its last", async () => {
    const field = { ...fields[3], name: "Reviewer", value: null };
    let stored: PageProperty[] = [];
    vi.mocked(api.post).mockImplementation(async (url) => {
      if (url === read) return { data: listResult(stored) };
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
    vi.mocked(api.post).mockResolvedValue({ data: listResult([]) });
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
    expect(await screen.findByText("Dec 4, 2026")).toBeTruthy();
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

  it("moves a field between legacy tied positions without reversing its neighbors", async () => {
    const tied = [
      fields[0],
      { ...fields[1], position: fields[0].position },
      fields[2],
    ];
    vi.mocked(api.post).mockImplementation(async (url, body) => {
      if (url === read) return { data: listResult(tied) };
      const { propertyId, position } = body as {
        propertyId: string;
        position: string;
      };
      return { data: { id: propertyId, position, schemaVersion: 2 } };
    });
    render(panel("one", true));
    fireEvent.keyDown(
      await screen.findByRole("button", { name: "Reorder Estimate" }),
      { key: "ArrowUp" },
    );
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(
      ["Status", "Estimate", "Decision date"],
    );
  });

  it("moves a field with the keyboard and saves one edited value without touching other fields", async () => {
    let stored = fields;
    vi.mocked(api.post).mockImplementation(async (url, payload) => {
      if (url === read) return { data: listResult(stored) };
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
        return { data: stored.find((p) => p.id === propertyId) };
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
      {
        pageId: "one",
        propertyId: "p2",
        position: expect.any(String),
        expectedSchemaVersion: 1,
      },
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
      if (url === read) return { data: listResult([field]) };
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
      if (url === read) return { data: listResult([field]) };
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
        listResult([{ ...field, schemaVersion: 4 }]),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(read + "/update", {
        pageId: "one",
        propertyId: field.id,
        expectedSchemaVersion: 3,
        expectedValue: field.value,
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
    expect(screen.getByText("The time will be removed.")).toBeTruthy();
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
        expectedValue: field.value,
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
      if (url === read) return { data: listResult([stored]) };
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
  it("retries a corrected email against the last successful save", async () => {
    const email: PageProperty = {
      ...fields[3],
      name: "Contact",
      type: "email",
      value: null,
    };
    vi.mocked(api.post).mockImplementation(async (url, payload) => {
      if (url === read) return { data: listResult([email]) };
      const next = (payload as ValuePatch).values.p3;
      if (next === "pat") throw new Error("Invalid property value");
      return { data: [{ ...email, value: next }] };
    });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Contact" }),
    );
    const input = screen.getByRole("textbox", { name: "Contact" });
    fireEvent.change(input, { target: { value: "pat" } });
    await waitFor(
      () =>
        expect(api.post).toHaveBeenCalledWith(
          read + "/values/update",
          expect.objectContaining({ values: { p3: "pat" } }),
        ),
      { timeout: 2400 },
    );
    await waitFor(() => expect(client.isMutating()).toBe(0));
    fireEvent.change(input, { target: { value: "pat@example.org" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        read + "/values/update",
        expect.objectContaining({
          values: { p3: "pat@example.org" },
          expectedValues: { p3: null },
        }),
      ),
    );
    expect(await screen.findByText("pat@example.org")).toBeTruthy();
  });

  it("keeps URL and email limits aligned with the server", async () => {
    const url = {
      ...fields[3],
      type: "url",
      name: "URL",
      value: "https://example.org/" + "x".repeat(1020),
    } as PageProperty;
    const email = {
      ...fields[5],
      type: "email",
      name: "Email",
    } as PageProperty;
    vi.mocked(api.post).mockResolvedValue({ data: listResult([url, email]) });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for URL" }),
    );
    const input = screen.getByRole("textbox", { name: "URL" });
    expect(input).toHaveProperty("maxLength", 2048);
    expect(input).toHaveProperty("value", url.value);
    fireEvent.blur(input);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit value for Email" }),
    );
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveProperty(
      "maxLength",
      320,
    );
  });

  it("replays an event received during the first read and ignores the stale response", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finish!: () => void;
    vi.mocked(api.post)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ data: listResult([fields[3]]) });
          }),
      )
      .mockResolvedValue({
        data: listResult([{ ...fields[3], value: "Current text" }]),
      });
    render(panel("one", true));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    act(() => {
      socket.emit("message", {
        operation: "pagePropertiesChanged",
        pageId: "one",
        propertyIds: ["p3"],
      });
    });
    await act(async () => finish());
    expect(await screen.findByText("Current text")).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Draft")).toBeNull();
  });

  it("refreshes only changed values and coalesces edits received during a read", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finish!: () => void;
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult(fields) })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({
                data: listResult([{ ...fields[3], value: "Earlier" }]),
              });
          }),
      )
      .mockResolvedValueOnce({
        data: listResult([{ ...fields[3], value: "Latest" }]),
      });
    render(panel("one", true));
    expect(await screen.findByText("Draft")).toBeTruthy();
    act(() => {
      for (let i = 0; i < 5; i++)
        socket.emit("message", {
          operation: "pagePropertiesChanged",
          pageId: "one",
          propertyIds: ["p3"],
        });
    });
    expect(api.post).toHaveBeenCalledTimes(2);
    await act(async () => finish());
    expect(await screen.findByText("Latest")).toBeTruthy();
    expect(screen.getAllByRole("term")).toHaveLength(fields.length);
    expect(
      vi
        .mocked(api.post)
        .mock.calls.slice(1)
        .map(([, body]) => body),
    ).toEqual([
      { pageId: "one", propertyIds: ["p3"] },
      { pageId: "one", propertyIds: ["p3"] },
    ]);
  });

  it("applies a successful response without an extra list read and still receives remote edits", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult(fields) })
      .mockResolvedValueOnce({ data: [{ ...fields[4], value: true }] })
      .mockResolvedValueOnce({
        data: listResult([{ ...fields[3], value: "Remote edit" }]),
      });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Edit value for Approved" }),
    );
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("checkbox", { name: "Edit value for Approved" }),
    ).toHaveProperty("checked", true);
    act(() => {
      socket.emit("message", {
        operation: "pagePropertiesChanged",
        pageId: "one",
      });
    });
    expect(await screen.findByText("Remote edit")).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(3);
  });

  it("does not overwrite a newer socket update with a late save response", async () => {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finish!: () => void;
    const saved = { ...fields[3], value: "Saved" };
    const remote = { ...fields[3], value: "Later edit" };
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult(fields) })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ data: [saved] });
          }),
      )
      .mockResolvedValue({ data: listResult([remote]) });
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    const input = screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(input, { target: { value: "Saved" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(finish).toBeDefined());
    act(() => {
      socket.emit("message", {
        operation: "pagePropertiesChanged",
        pageId: "one",
      });
    });
    await act(async () => {
      await Promise.resolve();
      finish();
    });
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(await screen.findByText("Later edit")).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(3);
  });

  it("refreshes live values and hides the open person picker when polling loses access", async () => {
    const owner: PageProperty = {
      ...fields[0],
      id: "owner",
      name: "Owner",
      type: "person",
      typeOptions: { allowMultiple: false },
      value: people[1].id,
      people: [people[1]],
    };
    const renamed = { ...owner, people: [{ ...people[1], name: "Alex Lee" }] };
    vi.mocked(api.post)
      .mockResolvedValueOnce({
        data: listResult([...fields, ...systemFields, owner]),
      })
      .mockResolvedValueOnce({
        data: listResult([systemFields[0], systemFields[2], renamed]),
      })
      .mockResolvedValueOnce({ data: { users: people } })
      .mockRejectedValueOnce(new Error("Forbidden"))
      .mockRejectedValueOnce(new Error("Forbidden"));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      render(panel("one", true));
      await screen.findByText("Draft");
      await act(async () => vi.advanceTimersByTimeAsync(60_000).then(() => {}));
      expect(api.post).toHaveBeenLastCalledWith(
        read,
        {
          pageId: "one",
          propertyIds: [systemFields[0].id, systemFields[2].id, owner.id],
        },
        expect.anything(),
      );
      expect(screen.getByText("Draft")).toBeTruthy();
      await screen.findByText("Alex Lee");
      fireEvent.click(
        screen.getByRole("button", { name: "Edit value for Owner" }),
      );
      await screen.findByRole("listbox");
      await act(async () => vi.advanceTimersByTimeAsync(60_000).then(() => {}));
      await waitFor(() => expect(screen.queryByText("Draft")).toBeNull());
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(screen.queryByText("Alex Lee")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  function recheckAccess() {
    const socket = new EventEmitter();
    store.set(
      socketAtom as PrimitiveAtom<Socket | null>,
      socket as unknown as Socket,
    );
    let finish!: (response: ReturnType<typeof listResult>) => void;
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: listResult(fields) })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = (data) => resolve({ data });
          }),
      );
    return async (response: ReturnType<typeof listResult>) => {
      act(() => {
        socket.emit("message", { operation: "accessChanged" });
      });
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Properties" })).toBeNull(),
      );
      expect(screen.queryByDisplayValue("Current work")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      await act(async () => finish(response));
      await screen.findByRole("region", { name: "Properties" });
    };
  }

  it("restores a draft only after access to the unchanged field is confirmed", async () => {
    const recheck = recheckAccess();
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), {
      target: { value: "Current work" },
    });
    await recheck(listResult(fields));
    const input = await screen.findByDisplayValue("Current work");
    expect(api.post).toHaveBeenCalledTimes(2);
    vi.mocked(api.post).mockResolvedValueOnce({
      data: [{ ...fields[3], value: "Current work" }],
    });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Current work")).toBeTruthy();
  });

  it("keeps dirty property settings in memory during a permission reset", async () => {
    const recheck = recheckAccess();
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit property Notes" }),
    );
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "Current work" },
    });
    await recheck(listResult(fields));
    expect(await screen.findByDisplayValue("Current work")).toBeTruthy();
  });

  it("does not resume a draft over a remote change", async () => {
    const recheck = recheckAccess();
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), {
      target: { value: "Current work" },
    });
    await recheck(listResult([{ ...fields[3], value: "Remote edit" }]));
    expect(await screen.findByText("Remote edit")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Unsaved edit" })).toBeTruthy();
    expect(api.post).toHaveBeenCalledTimes(2);
  });

  it("discards drafts when edit access is revoked, even if restored later", async () => {
    const recheck = recheckAccess();
    render(panel("one", true));
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit value for Notes" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), {
      target: { value: "Current work" },
    });
    await recheck(listResult(fields, false));
    expect(
      screen.queryByRole("button", { name: "Edit value for Notes" }),
    ).toBeNull();
    act(() =>
      client.setQueryData(
        ["page-properties", "alice", "one"],
        listResult(fields),
      ),
    );
    await screen.findByRole("button", { name: "Edit value for Notes" });
    expect(screen.queryByDisplayValue("Current work")).toBeNull();
    expect(screen.queryByText("Unsaved edit")).toBeNull();
    expect(api.post).toHaveBeenCalledTimes(2);
  });
});
