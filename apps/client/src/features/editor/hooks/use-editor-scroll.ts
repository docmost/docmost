import type { Editor } from "@tiptap/react";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { scrollToPageAnchor } from "@/features/editor/utils/scroll-to-page-anchor";

const USER_SCROLL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"];

export function useEditorScroll(editor: Editor | null, visible = true) {
  const { hash } = useLocation();

  useEffect(() => {
    if (!editor || !visible || hash.length < 2) return;
    const fragment = hash.slice(1);
    let timer: ReturnType<typeof setTimeout>;
    let resizeObserver: ResizeObserver | undefined;

    function stopFollowing() {
      clearTimeout(timer);
      resizeObserver?.disconnect();
      for (const type of USER_SCROLL_EVENTS) {
        window.removeEventListener(type, stopFollowing);
      }
    }

    // Images without a stored size grow as they load and push the anchor down.
    function followAnchor(root: HTMLElement) {
      resizeObserver = new ResizeObserver(() => scrollToPageAnchor(root, fragment));
      resizeObserver.observe(root);
      for (const type of USER_SCROLL_EVENTS) {
        window.addEventListener(type, stopFollowing, { passive: true });
      }
      timer = setTimeout(stopFollowing, 10_000);
    }

    // A collaborative page can receive its content after the editor mounts.
    function scrollToAnchor(attempt: number) {
      if (editor.isDestroyed) return;
      if (scrollToPageAnchor(editor.view.dom, fragment)) {
        followAnchor(editor.view.dom);
      } else if (attempt < 50) {
        timer = setTimeout(() => scrollToAnchor(attempt + 1), 200);
      }
    }

    scrollToAnchor(0);
    return stopFollowing;
  }, [editor, visible, hash]);
}
