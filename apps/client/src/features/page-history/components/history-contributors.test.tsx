import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { afterAll, afterEach, beforeAll, it, vi } from "vitest";
import type { IPageHistory } from "../types/page.types";
import HistoryContributors from "./history-contributors";

const maya = { id: "1", name: "Maya Chen", avatarUrl: "" };
const leo = { id: "2", name: "Leo Kim", avatarUrl: "" };
const i18n = createInstance();

beforeAll(async () => {
  vi.stubGlobal("matchMedia", vi.fn());
  await i18n.init({
    lng: "en-US",
    resources: {},
    interpolation: { escapeValue: false },
  });
});

afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function renderContributors(history: Partial<IPageHistory>) {
  render(
    <I18nextProvider i18n={i18n}>
      <MantineProvider env="test">
        <button>
          <HistoryContributors history={{ lastUpdatedBy: leo, ...history }} />
        </button>
      </MantineProvider>
    </I18nextProvider>,
  );
}

it("keeps the first occurrence of each source and user, including manual edits", () => {
  renderContributors({
    contributors: [leo, maya],
    attributions: [
      { userId: maya.id, source: "docmost_ai" },
      { userId: leo.id, source: "mcp", client: "claude" },
      { userId: maya.id, source: "editor" },
      { userId: maya.id, source: "docmost_ai" },
      { userId: leo.id, source: "mcp", client: "chatgpt" },
    ],
  });

  screen.getByRole("button", {
    name: "Docmost AI with Maya Chen Claude with Leo Kim Maya Chen ChatGPT with Leo Kim",
  });
});

it("keeps the full names of legacy contributors and ignores an unrelated last editor", () => {
  const name = "Alexandria & Sam de la Cruz-Rodríguez";
  renderContributors({
    attributions: null,
    contributors: [maya, { id: "3", name, avatarUrl: "" }],
  });

  screen.getByRole("button", { name: `Maya Chen ${name}` });
});

it("falls back to the last editor for versions without contributors", () => {
  renderContributors({ contributors: [] });
  screen.getByRole("button", { name: "Leo Kim" });
});

it("does not assign missing users to the last editor or display arbitrary client names", () => {
  renderContributors({
    contributors: [maya],
    attributions: [
      { userId: "missing", source: "docmost_ai" },
      { userId: leo.id, source: "mcp", client: "other" as "claude" },
      { userId: leo.id, source: "mcp" },
    ],
  });

  screen.getByRole("button", {
    name: "Docmost AI with Unknown user MCP with Leo Kim Maya Chen",
  });
});
