import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { TiptapVideo } from "@docmost/editor-ext";
import { afterEach, describe, expect, it } from "vitest";

let editor: Editor | undefined;

function createEditor(src: string) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [
      StarterKit,
      TiptapVideo.configure({
        resize: {
          enabled: true,
          directions: ["left", "right"],
          minWidth: 24,
          minHeight: 16,
          alwaysPreserveAspectRatio: true,
        },
        printLabel: (name: string) => (name ? `Video: ${name}` : "Video"),
      }),
    ],
    content: { type: "doc", content: [{ type: "video", attrs: { src } }] },
  });
  return { editor, element };
}

afterEach(() => {
  editor?.destroy();
  editor = undefined;
  document.body.innerHTML = "";
});

describe("video print label", () => {
  it("labels the video with its decoded file name for print", () => {
    const { element } = createEditor("/files/public/0199a8f2/Team%20demo.mp4?jwt=abc");
    expect(element.querySelector(".print-only")?.textContent).toBe("Video: Team demo.mp4");
  });

  it("updates the label when the video changes", () => {
    const { editor, element } = createEditor("/files/0199a8f2/Old.mp4");
    editor.chain().setNodeSelection(0).updateAttributes("video", { src: "/files/0199a8f2/New.mp4" }).run();
    expect(element.querySelector(".print-only")?.textContent).toBe("Video: New.mp4");
  });

  it("labels a data video without its encoded body", () => {
    const { element } = createEditor("data:video/mp4;base64,AAAA");
    expect(element.querySelector(".print-only")?.textContent).toBe("Video");
  });

  it("labels an address ending in a slash without a name", () => {
    const { element } = createEditor("https://example.com/stream/");
    expect(element.querySelector(".print-only")?.textContent).toBe("Video");
  });

  it("keeps one label after an update", () => {
    const { editor, element } = createEditor("/files/0199a8f2/Old.mp4");
    editor.chain().setNodeSelection(0).updateAttributes("video", { src: "data:video/mp4;base64,AAAA" }).run();
    expect(element.querySelectorAll(".print-only")).toHaveLength(1);
    expect(element.querySelector(".print-only")?.textContent).toBe("Video");
  });
});
