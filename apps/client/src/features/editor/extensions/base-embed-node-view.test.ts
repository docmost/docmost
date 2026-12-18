import { Editor } from "@tiptap/core";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { mainExtensions } from "@/features/editor/extensions/extensions";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

type ViewDesc = { stopEvent: (event: Event) => boolean };

const editors: Editor[] = [];

beforeAll(() => {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("ResizeObserver", NoopObserver);
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
  document.body.replaceChildren();
});

function mountEmbed() {
  const editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: mainExtensions,
    content: { type: "doc", content: [{ type: "base", attrs: { pageId: "base-1" } }] },
  });
  editors.push(editor);
  const dom = editor.view.nodeDOM(0) as HTMLElement;
  return { dom, nodeView: (dom as unknown as { pmViewDesc: ViewDesc }).pmViewDesc };
}

function child(parent: HTMLElement, attribute?: string) {
  const element = parent.appendChild(document.createElement("div"));
  if (attribute) element.setAttribute(attribute, "");
  return element;
}

function mouseDownOn(target: Element) {
  const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "target", { value: target });
  return event;
}

it("keeps the editor out of presses on timeline bars and creatable tracks in a base embed", () => {
  const { dom, nodeView } = mountEmbed();
  const label = child(child(dom, "data-timeline-bar"));
  const track = child(dom, "data-timeline-creatable");
  const elsewhere = child(dom);

  expect(nodeView.stopEvent(mouseDownOn(label))).toBe(true);
  expect(nodeView.stopEvent(mouseDownOn(track))).toBe(true);
  expect(nodeView.stopEvent(mouseDownOn(elsewhere))).toBe(false);
});
