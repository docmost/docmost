import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { blockAt } from "./block-actions";
import { startTouchDrag } from "./touch-drag";

describe("touch block dragging", () => {
  let editor: Editor;
  let grip: HTMLButtonElement;
  let cancel: () => void;
  const onDrag = vi.fn();
  const onEnd = vi.fn();

  function pointer(type: string, y: number) {
    // This jsdom version has MouseEvent but no PointerEvent constructor.
    return Object.assign(new MouseEvent(type, { clientX: 12, clientY: y }), {
      pointerId: 1,
      pointerType: "touch",
    }) as PointerEvent;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    editor = new Editor({
      extensions: [StarterKit.configure({ trailingNode: false })],
      content: "<p>A</p><p>B</p><p>C</p>",
    });
    grip = document.createElement("button");
    grip.setPointerCapture = vi.fn();
    const last = editor.view.nodeDOM(6) as HTMLElement;
    last.getBoundingClientRect = () => new DOMRect(32, 160, 300, 30);
    editor.view.posAtCoords = () => ({ pos: 7, inside: 6 });
    cancel = startTouchDrag(editor, blockAt(editor, 0)!, grip, pointer("pointerdown", 110), onDrag, onEnd);
  });

  afterEach(() => {
    cancel();
    editor.destroy();
  });

  it("treats slight motion as a tap", () => {
    grip.dispatchEvent(pointer("pointermove", 114));
    grip.dispatchEvent(pointer("pointerup", 114));
    expect(onDrag).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(editor.state.doc.textContent).toBe("ABC");
  });

  it.each([
    ["pointerup", 162, "BAC"],
    ["pointerup", 186, "BCA"],
    ["pointercancel", 186, "ABC"],
    ["lostpointercapture", 186, "ABC"],
  ] as const)("handles %s at y=%i", (type, y, result) => {
    grip.dispatchEvent(pointer("pointermove", y));
    expect(document.querySelector(".block-drop-indicator")).toBeTruthy();
    grip.dispatchEvent(pointer(type, y));
    expect(document.querySelector(".block-drop-indicator")).toBeNull();
    expect(onDrag).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(editor.state.doc.textContent).toBe(result);
    editor.state.doc.check();
  });

  it("aborts if a collaborator replaces the source during the drag", () => {
    grip.dispatchEvent(pointer("pointermove", 186));
    editor.commands.setContent("<p>Changed</p><p>B</p><p>C</p>");
    grip.dispatchEvent(pointer("pointerup", 186));
    expect(editor.state.doc.textContent).toBe("ChangedBC");
  });
});
