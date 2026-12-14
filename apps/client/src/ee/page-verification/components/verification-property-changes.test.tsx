import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VerificationPropertyChanges } from "./verification-property-changes";
import type { VerificationProperty } from "../types/page-verification.types";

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
beforeEach(() =>
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
);
afterEach(() => vi.unstubAllGlobals());

describe("verification property comparison", () => {
  const field = {
    id: "phase",
    name: "Phase",
    type: "select",
    position: "a0",
    value: "blue",
    typeOptions: {
      choices: [{ id: "blue", name: "Pending", color: "gray" }],
      choiceOrder: ["blue"],
    },
  } satisfies VerificationProperty;
  it("shows exact stored values when formatting rounds both to 123", () => {
    const before = {
      ...field,
      type: "number",
      value: 123.11,
      typeOptions: { format: "plain", precision: 0 },
    } satisfies VerificationProperty;
    render(
      <MantineProvider env="test">
        <VerificationPropertyChanges
          changes={[
            {
              before,
              after: { ...before, value: 123.44 },
              settingsChanged: false,
            },
          ]}
        />
      </MantineProvider>,
    );
    const [left, right] = screen.getAllByRole("cell");
    expect(left.textContent).toContain("123.11");
    expect(right.textContent).toContain("123.44");
  });

  it("renders each version with its own name and option definitions", () => {
    const after = {
      ...field,
      name: "Milestone",
      typeOptions: {
        ...field.typeOptions,
        choices: [{ id: "blue", name: "Reviewed", color: "blue" }],
      },
    };
    render(
      <MantineProvider env="test">
        <VerificationPropertyChanges
          changes={[
            { before: field, after, settingsChanged: true },
            {
              before: null,
              after: { ...field, id: "empty", name: "Empty", value: null },
              settingsChanged: false,
            },
          ]}
        />
      </MantineProvider>,
    );
    const cells = screen.getAllByRole("cell");
    expect(within(cells[0]).getByText("Phase")).toBeTruthy();
    expect(within(cells[0]).getByText("Pending")).toBeTruthy();
    expect(within(cells[1]).getByText("Milestone")).toBeTruthy();
    expect(within(cells[1]).getByText("Reviewed")).toBeTruthy();
    expect(within(cells[2]).getByText("Property absent")).toBeTruthy();
    expect(within(cells[3]).getByText("No value")).toBeTruthy();
  });

  it.each([{ changes: [] }, { changes: undefined }])(
    "omits the table for changes $changes",
    ({ changes }) => {
      render(
        <MantineProvider env="test">
          <VerificationPropertyChanges changes={changes} />
        </MantineProvider>,
      );
      expect(screen.queryByRole("table")).toBeNull();
    },
  );
});
