import { useEffect, useMemo, useState } from "react";

// Keep a joined room when the tab goes back into the background.
export function useFirstPageVisibility(pageId: string | undefined) {
  const page = useMemo(
    () => ({
      pageId,
      initiallyHidden: !!pageId && document.visibilityState !== "visible",
    }),
    [pageId],
  );
  const [revealed, setRevealed] = useState<typeof page>();
  const ready = !page.initiallyHidden || revealed === page;

  useEffect(() => {
    if (ready) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") setRevealed(page);
    };
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [page, ready]);

  return { ready, initiallyHidden: page.initiallyHidden };
}
