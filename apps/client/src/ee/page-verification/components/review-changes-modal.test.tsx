import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { it, expect, vi, afterEach } from "vitest";
import { ReviewChangesModal } from "@/ee/page-verification/components/review-changes-modal";
import { PageVerificationModal } from "./page-verification-modal";
import { reviewChangesAtom } from "@/ee/page-verification/atoms/review-changes-atom";
vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => true }));
vi.mock("@/ee/hooks/use-upgrade-label", () => ({}));
vi.mock("@/features/page/queries/page-query", () => ({}));
vi.mock("@/ee/page-verification/hooks/use-review-changes-deep-link", () => ({}));
vi.mock("./setup-verification-form", () => ({}));
vi.mock("./manage-verification-form", () => ({
  ManageVerificationForm: () => <div>reviewer@example.invalid</div>,
}));
vi.mock("@/main", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    i18n: { language: "en-US" },
    t: (key: string) => key,
  }),
}));
vi.mock("@/hooks/use-time-ago", () => ({ useTimeAgo: () => "" }));
vi.mock("@/features/page-history/hooks", () => ({
  useDiffNavigation: () => ({}),
}));
vi.mock("@/features/page-history/components/history-editor", () => ({
  HistoryEditor: () => <div>DocumentHistory</div>,
}));
vi.mock("@/features/page-history/components/history-diff-bar", () => ({
  default: () => null,
}));
vi.mock("@/ee/page-verification/queries/page-verification-query", () => ({
  usePageVerificationInfoQuery: () => ({
    data: {
      status: "invalidated",
      type: "expiring",
      pageId: "p",
      verifiedHistoryId: "h",
    },
  }),
  usePageVerificationChangesQuery: () => {
    const before = {
      id: "x",
      name: "PrivateSetting",
      type: "text",
      position: "a0",
      value: "OldConfidential",
      typeOptions: {},
    };
    return {
      data: {
        current: { title: "Page", content: null },
        type: "expiring",
        verified: {
          title: "Page",
          content: null,
          hasChanges: true,
          documentChanged: false,
          propertyChanges: [
            {
              before,
              after: { ...before, value: "NewConfidential" },
              settingsChanged: false,
            },
          ],
        },
      },
    };
  },
}));
afterEach(() => vi.unstubAllGlobals());
it("hides both the private comparison and the underlying verification form in print", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const store = createStore();
  store.set(reviewChangesAtom, { pageId: "p", source: "link" });
  render(
    <Provider store={store}>
      <MantineProvider env="test">
        <PageVerificationModal pageId="p" opened onClose={() => {}} />
        <ReviewChangesModal pageId="p" onOpenVerification={() => {}} />
      </MantineProvider>
    </Provider>,
  );
  const current = await screen.findByText("NewConfidential");
  const root = current.closest(".print-hide");
  expect(root).toBeTruthy();
  expect(root.contains(screen.getByText("OldConfidential"))).toBe(true);
  expect(root.contains(current.closest('[role="dialog"]'))).toBe(true);
  const contact = screen.getByText("reviewer@example.invalid");
  const form = contact.closest('[role="dialog"]');
  expect(form).toBeTruthy();
  expect(form.closest(".print-hide")).toBeTruthy();
});
