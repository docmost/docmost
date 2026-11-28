import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { insertBaseEmbedBlock } from "@/features/editor/components/base-embed/insert-base-embed";
import CommandList from "./command-list";
import { getSuggestionItems } from "./menu-items";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});
vi.mock("@/i18n.ts", async () => {
  const { createInstance } = await import("i18next");
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: {} });
  return { default: i18n };
});
vi.mock("@/features/editor/components/base-embed/insert-base-embed", () => ({
  insertBaseEmbedBlock: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeAll(() => {
  window.matchMedia ??= (media) =>
    ({
      media,
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
});

const range = { from: 1, to: 2 };
const editor = { isDestroyed: false };

const renderTimeline = (features: string[]) => {
  const store = createStore();
  store.set(entitlementAtom, { tier: "enterprise", features } as any);
  const command = vi.fn((item) => item.command({ editor, range }));
  const items = getSuggestionItems({ query: "timeline" });
  render(
    <Provider store={store}>
      <MantineProvider>
        <CommandList
          items={items}
          command={command}
          editor={editor}
          range={range}
        />
      </MantineProvider>
    </Provider>,
  );
  return {
    command,
    option: screen.getByRole("option", { name: /Timeline/ }),
  };
};

describe("slash menu timeline item", () => {
  it("is disabled with the Enterprise badge without the timeline feature", () => {
    const { option, command } = renderTimeline(["bases"]);
    expect(option.getAttribute("aria-disabled")).toBe("true");
    expect(within(option).queryByText("Enterprise")).not.toBeNull();
    fireEvent.click(option);
    expect(command).not.toHaveBeenCalled();
  });

  it("inserts a timeline base when both features are present", () => {
    const { option } = renderTimeline(["bases", "bases:timeline"]);
    expect(option.getAttribute("aria-disabled")).toBe("false");
    fireEvent.click(option);
    expect(insertBaseEmbedBlock).toHaveBeenCalledWith(editor, {
      range,
      template: "timeline",
    });
  });
});
