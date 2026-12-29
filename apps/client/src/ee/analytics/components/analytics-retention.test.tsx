import { MantineProvider } from "@mantine/core";
import { modals } from "@mantine/modals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import {
  currentUserAtom,
  workspaceAtom,
} from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import { updateWorkspace } from "@/features/workspace/services/workspace-service";
import type { IWorkspace } from "@/features/workspace/types/workspace.types";
import { isCloud } from "@/lib/config";
import {
  useDashboardAnalyticsPeriod,
  usePageAnalyticsPeriod,
} from "../hooks/use-analytics-period";
import AnalyticsRetention from "./analytics-retention";
import { PeriodControl } from "./period-control";

vi.mock("@/features/workspace/services/workspace-service", () => ({
  updateWorkspace: vi.fn(),
}));
vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => true }));
vi.mock("@/ee/hooks/use-upgrade-label", () => ({ useUpgradeLabel: () => "" }));
vi.mock("@/lib/config", () => ({ isCloud: vi.fn() }));
vi.mock("../lib/analytics-format", () => ({ browserTimezone: () => "UTC" }));
vi.mock("@mantine/modals", () => ({ modals: { openConfirmModal: vi.fn() } }));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (text: string, params?: { count: number }) =>
      text.replace("{{count}}", String(params?.count)),
  }),
}));

const scrollIntoView = HTMLElement.prototype.scrollIntoView;
HTMLElement.prototype.scrollIntoView = vi.fn();
afterAll(() => {
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
});

function ReportPicker() {
  const { control, period } = usePageAnalyticsPeriod();
  return (
    <>
      <PeriodControl {...control} />
      <output>{period.days}</output>
    </>
  );
}

function setup(
  cloud: boolean,
  retentionDays: number | null,
  store = createStore(),
) {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(isCloud).mockReturnValue(cloud);
  const workspace = (days?: number | null) =>
    ({
      id: "ws",
      analyticsRetentionDays: days,
    }) as IWorkspace;
  vi.mocked(updateWorkspace).mockImplementation(async (data) =>
    workspace(data.analyticsRetentionDays),
  );
  store.set(currentUserAtom, {
    user: { role: "owner" },
    workspace: workspace(retentionDays),
  } as ICurrentUser);
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider env="test">
          <AnalyticsRetention />
          <ReportPicker />
        </MantineProvider>
      </QueryClientProvider>
    </Provider>,
  );
  return () => store.get(workspaceAtom)?.analyticsRetentionDays;
}

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function select(label: string, name: string) {
  fireEvent.click(screen.getByLabelText(label, { selector: "input" }));
  fireEvent.click(screen.getByRole("option", { name }));
}

function enter(value: string) {
  fireEvent.change(screen.getByLabelText("Retention period"), {
    target: { value },
  });
}

it.each([
  [1, "all"],
  [6, "all"],
  [7, 7],
  [27, 7],
  [28, 28],
  [29, 28],
  [30, 28],
  [89, 28],
  [90, 90],
  [365, 90],
  [730, 90],
  [null, 90],
])(
  "opens space and workspace dashboards with retention %s on %s days each visit",
  (analyticsRetentionDays, expectedDays) => {
    vi.mocked(isCloud).mockReturnValue(false);
    localStorage.setItem("analytics-period", JSON.stringify("all"));
    const store = createStore();
    store.set(currentUserAtom, {
      workspace: { analyticsRetentionDays },
    } as ICurrentUser);
    const open = () =>
      renderHook(useDashboardAnalyticsPeriod, {
        wrapper: ({ children }) => (
          <Provider store={store}>{children}</Provider>
        ),
      });
    const visit = open();
    expect(visit.result.current.period.days).toBe(expectedDays);
    expect(visit.result.current.control.options).toContain(expectedDays);
    act(() => visit.result.current.control.onChange("all"));
    visit.rerender();
    expect(visit.result.current.period.days).toBe("all");
    visit.unmount();
    expect(open().result.current.period.days).toBe(expectedDays);
  },
);

it("uses 28 days when retention drops below the saved page preset", () => {
  localStorage.setItem("analytics-period", "90");
  setup(false, 45);
  expect(screen.getByDisplayValue("Last 28 days")).toBeTruthy();
  expect(screen.getByText("28")).toBeTruthy();
});

it.each([
  [14, "Last 7 days", "7"],
  [3, "All time", "all"],
] as const)(
  "uses a valid page period with %s days retained",
  (days, label, value) => {
    localStorage.setItem("analytics-period", "90");
    setup(false, days);
    expect(screen.getByDisplayValue(label)).toBeTruthy();
    expect(screen.getByText(value)).toBeTruthy();
  },
);

it("displays a shorter stored period and requires 30 days for changes", async () => {
  const store = createStore();
  const saved = setup(false, 730, store);
  act(() => {
    store.set(workspaceAtom, {
      ...store.get(workspaceAtom),
      analyticsRetentionDays: 14,
    });
  });
  const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
  expect(screen.getByDisplayValue("14")).toBeTruthy();
  expect(screen.queryByText("Enter at least 30 days.")).toBeNull();
  expect(save.disabled).toBe(true);

  enter("29");
  expect(screen.getByText("Enter at least 30 days.")).toBeTruthy();
  expect(save.disabled).toBe(true);
  expect(updateWorkspace).not.toHaveBeenCalled();
  enter("30");
  fireEvent.click(save);
  await waitFor(() => expect(saved()).toBe(30));
  expect(screen.getByDisplayValue("Last 28 days")).toBeTruthy();
});

it("allows custom self-hosted retention of at least 30 days", async () => {
  const saved = setup(false, 30);
  select("Analytics retention", "Custom");
  const save = screen.getByRole("button", {
    name: "Save",
  }) as HTMLButtonElement;
  for (const invalid of ["29", ""]) {
    enter(invalid);
    expect(save.disabled).toBe(true);
  }
  enter("45");
  fireEvent.click(save);
  await waitFor(() => expect(saved()).toBe(45));
  expect(modals.openConfirmModal).not.toHaveBeenCalled();
  expect(updateWorkspace).toHaveBeenCalledWith({ analyticsRetentionDays: 45 });
  fireEvent.click(screen.getByLabelText("Time period", { selector: "input" }));
  expect(screen.getByRole("option", { name: "All time" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "Last 45 days" })).toBeNull();
  expect(screen.queryByRole("option", { name: "Last 90 days" })).toBeNull();
  expect(screen.queryByRole("option", { name: "Last 12 months" })).toBeNull();
});

it("saves Unlimited as null and confirms a return to finite retention", async () => {
  const saved = setup(false, 730);
  expect(screen.getByDisplayValue("24 months")).toBeTruthy();
  select("Analytics retention", "Unlimited");
  await waitFor(() => expect(saved()).toBeNull());
  expect(updateWorkspace).toHaveBeenCalledWith({
    analyticsRetentionDays: null,
  });
  expect(screen.getByDisplayValue("Unlimited")).toBeTruthy();
  expect(screen.getByDisplayValue("Last 28 days")).toBeTruthy();
  expect(modals.openConfirmModal).not.toHaveBeenCalled();
  select("Analytics retention", "12 months");
  const [confirmation] = vi.mocked(modals.openConfirmModal).mock.calls[0];
  expect(saved()).toBeNull();
  act(() => confirmation.onConfirm?.());
  await waitFor(() => expect(saved()).toBe(365));
});

it("keeps the custom period in settings and shows All time in reports", () => {
  setup(false, 1095);
  expect(screen.getByDisplayValue("3")).toBeTruthy();
  const unit = screen.getByLabelText<HTMLInputElement>("Retention unit", {
    selector: "input",
  });
  expect(unit.value).toBe("years");
  select("Time period", "All time");
  expect(screen.getByDisplayValue("All time")).toBeTruthy();
  expect(screen.getByText("all")).toBeTruthy();
});

it("hides retention and ignores the workspace period on Cloud", () => {
  setup(true, 30);
  expect(screen.queryByLabelText("Analytics retention")).toBeNull();
  select("Time period", "Last 12 months");
  expect(screen.getByText("365")).toBeTruthy();
  select("Time period", "All time");
  expect(screen.getByText("all")).toBeTruthy();
});

it.each([365, 730, 3650, null])(
  "offers Last 12 months and All time for retention %s",
  (retention) => {
    setup(false, retention);
    fireEvent.click(
      screen.getByLabelText("Time period", { selector: "input" }),
    );
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      "Last 7 days",
      "Last 28 days",
      "Last 90 days",
      "Last 12 months",
      "All time",
    ]);
  },
);

it("confirms a shorter self-hosted period before saving", async () => {
  const saved = setup(false, 730);
  select("Analytics retention", "30 days");
  expect(updateWorkspace).not.toHaveBeenCalled();
  const [confirmation] = vi.mocked(modals.openConfirmModal).mock.calls[0];
  act(() => confirmation.onConfirm?.());
  await waitFor(() => expect(saved()).toBe(30));
  expect(screen.getByDisplayValue("Last 28 days")).toBeTruthy();
  select("Time period", "Last 7 days");
  expect(screen.getByText("7")).toBeTruthy();
});

it.each([
  ["months", "24"],
  ["years", "2"],
])("stores self-hosted custom %s as days", async (unit, amount) => {
  const saved = setup(false, 45);
  select("Retention unit", unit);
  enter(amount);
  expect(screen.getByText("730 days")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saved()).toBe(730));
  expect(screen.getByDisplayValue("24 months")).toBeTruthy();
  select("Time period", "All time");
});
