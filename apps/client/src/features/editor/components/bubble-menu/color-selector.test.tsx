import { useState } from "react";
import { MantineProvider } from "@mantine/core";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@docmost/editor-ext";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ColorSelector } from "./color-selector";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (label: string) => label }),
}));

const editors: Editor[] = [];

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  cleanup();
  editors.splice(0).forEach((editor) => editor.destroy());
  vi.unstubAllGlobals();
});

it.each([
  ["a palette color", "#E00000", { from: 1, to: 4 }, "#E00000"],
  ["an imported color", "#13579b", { from: 1, to: 4 }, "#13579b"],
  ["a cursor inside colored text", "#E00000", { from: 2, to: 2 }, "#E00000"],
  ["mixed colors", "#E00000", { from: 1, to: 10 }, null],
])(
  "shows the selection's text color on the bar for %s",
  (_case, color, selection, expected) => {
    const editor = new Editor({
      extensions: [StarterKit, TextStyle, Color],
      content: "<p>Red plain</p>",
    });
    editors.push(editor);
    editor
      .chain()
      .setTextSelection({ from: 1, to: 4 })
      .setColor(color)
      .setTextSelection(selection)
      .run();

    render(
      <MantineProvider env="test">
        <ColorSelector editor={editor} isOpen={false} setIsOpen={() => {}} />
      </MantineProvider>,
    );

    const bar = screen
      .getByRole("button", { name: "Text color" })
      .querySelector("[data-text-color]");
    expect(bar?.getAttribute("data-text-color") ?? null).toBe(expected);
  },
);

function OpenableColorSelector({ editor }: { editor: Editor }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <ColorSelector editor={editor} isOpen={isOpen} setIsOpen={setIsOpen} />
  );
}

// A keyboard press clicks with detail 0, a mouse click with detail 1.
it.each([
  ["a mouse click", 1, null],
  ["the keyboard", 0, "0"],
])(
  "focuses the first swatch only when opened from %s",
  async (_how, detail, focusedSwatch) => {
    const editor = new Editor({
      extensions: [StarterKit, TextStyle, Color],
      content: "<p>Text</p>",
    });
    editors.push(editor);
    render(
      <MantineProvider env="test">
        <OpenableColorSelector editor={editor} />
      </MantineProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Text color" }), {
      detail,
    });

    const popover = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(popover.contains(document.activeElement)).toBe(true),
    );
    expect(
      (document.activeElement as HTMLElement).dataset.colorIndex ?? null,
    ).toBe(focusedSwatch);
  },
);
