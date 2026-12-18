import { useState } from "react";
import { useIntersection } from "@mantine/hooks";
import { isPreviewInView, PREVIEW_VISIBILITY_THRESHOLDS } from "../utils/preview-visibility";

export function useLazyPreview(mode: "embed" | "thumbnail" | "immediate") {
  const thumbnail = mode === "thumbnail";
  const { ref, entry } = useIntersection<HTMLElement>({
    threshold: thumbnail ? 0 : PREVIEW_VISIBILITY_THRESHOLDS,
  });
  const [seen, setSeen] = useState(mode === "immediate");

  // Stop observing after first visibility so scrolling preserves the viewer's state.
  if (!seen && entry && (thumbnail ? entry.isIntersecting : isPreviewInView(entry))) setSeen(true);

  return { ref: seen ? undefined : ref, seen };
}
