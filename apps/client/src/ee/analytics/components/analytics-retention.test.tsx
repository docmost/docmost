import { MantineProvider } from "@mantine/core";
import { modals } from "@mantine/modals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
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
import { useAnalyticsPeriod } from "../hooks/use-analytics-period";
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
  const { control } = useAnalyticsPeriod();
  return <PeriodControl {...control} />;
}

function setup(cloud: boolean, retentionDays?: number) {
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
  const workspace = (days?: number) =>
    ({
      id: "ws",
      settings: { analytics: { retentionDays: days } },
    }) as IWorkspace;
  vi.mocked(updateWorkspace).mockImplementation(async (data) =>
    workspace(data.analyticsRetentionDays),
  );
  const store = createStore();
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
  return () => store.get(workspaceAtom)?.settings?.analytics?.retentionDays;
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

it("defaults to 12 months and limits Cloud owners to 30–365 days", async () => {
  const saved = setup(true);
  const picker = screen.getByLabelText("Analytics retention", {
    selector: "input",
  }) as HTMLInputElement;
  expect(picker.value).toBe("12 months");
  fireEvent.click(picker);
  expect(screen.queryByRole("option", { name: "24 months" })).toBeNull();
  fireEvent.click(screen.getByRole("option", { name: "Custom" }));
  const save = screen.getByRole("button", {
    name: "Save",
  }) as HTMLButtonElement;
  for (const invalid of ["29", "366", ""]) {
    enter(invalid);
    expect(save.disabled).toBe(true);
  }
  enter("45");
  fireEvent.click(save);
  await waitFor(() => expect(saved()).toBe(45));
  expect(modals.openConfirmModal).not.toHaveBeenCalled();
  expect(updateWorkspace).toHaveBeenCalledWith({ analyticsRetentionDays: 45 });
  fireEvent.click(screen.getByLabelText("Time period", { selector: "input" }));
  expect(screen.getByRole("option", { name: "Last 45 days" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "Last 90 days" })).toBeNull();
});

it("shows the full custom period in the self-hosted report picker", () => {
  setup(false, 1095);
  expect(screen.getByDisplayValue("3")).toBeTruthy();
  const unit = screen.getByLabelText<HTMLInputElement>("Retention unit", {
    selector: "input",
  });
  expect(unit.value).toBe("years");
  select("Time period", "Last 3 years");
});

it("confirms a shorter self-hosted period before saving", async () => {
  const saved = setup(false, 730);
  select("Analytics retention", "30 days");
  expect(updateWorkspace).not.toHaveBeenCalled();
  const [confirmation] = vi.mocked(modals.openConfirmModal).mock.calls[0];
  act(() => confirmation.onConfirm?.());
  await waitFor(() => expect(saved()).toBe(30));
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
  select("Time period", "Last 24 months");
});
