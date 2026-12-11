import { useEffect } from "react";
import {
  trackPageView,
  trackPublicPageView,
} from "@/ee/analytics/services/analytics-tracking-service";
import { PageViewType } from "@/ee/analytics/types/analytics.types";

const ENGAGED_AFTER_MS = 20_000;

type Sender = (type: PageViewType) => Promise<void>;

// counts a view once the page is visible, and an engaged view after 20s of visible time
function watchPageView(send: Sender): () => void {
  let visibleMs = 0;
  let visibleSince: number | null = null;
  let viewSent = false;
  let engagedSent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const fire = (type: PageViewType) => {
    send(type).catch(() => undefined);
  };

  const onVisible = () => {
    if (!viewSent) {
      viewSent = true;
      fire("view");
    }
    visibleSince = Date.now();
    if (engagedSent) return;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        engagedSent = true;
        fire("engaged");
      },
      Math.max(0, ENGAGED_AFTER_MS - visibleMs),
    );
  };

  const onHidden = () => {
    if (visibleSince !== null) visibleMs += Date.now() - visibleSince;
    visibleSince = null;
    clearTimeout(timer);
  };

  const handleVisibility = () =>
    document.visibilityState === "visible" ? onVisible() : onHidden();

  if (document.visibilityState === "visible") onVisible();
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    document.removeEventListener("visibilitychange", handleVisibility);
    clearTimeout(timer);
  };
}

export function usePageViewTracking(
  pageId: string | undefined,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled || !pageId) return;
    return watchPageView((type) => trackPageView({ pageId, type }));
  }, [pageId, enabled]);
}

export function usePublicPageViewTracking(
  pageId: string | undefined,
  enabled: boolean,
  spaceSlug?: string,
) {
  useEffect(() => {
    if (!enabled || !pageId) return;
    return watchPageView((type) =>
      trackPublicPageView({ pageId, type, spaceSlug }),
    );
  }, [pageId, enabled, spaceSlug]);
}
