import type { Editor } from "@tiptap/core";
import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, it } from "vitest";
import { requestFilePicker, useFilePicker } from "./use-file-picker";

it("opens a new file picker only once and only for the initiating editor", () => {
  const editor = { isEditable: true } as Editor;
  const other = { isEditable: true } as Editor;
  const key = requestFilePicker(editor);
  const opened = (owner: Editor) => {
    const { result, unmount } = renderHook(() => useFilePicker(owner, key), { wrapper: StrictMode });
    unmount();
    return result.current[0];
  };
  expect(opened(other)).toBe(false);
  expect(opened(editor)).toBe(true);
  expect(opened(editor)).toBe(false);
});
