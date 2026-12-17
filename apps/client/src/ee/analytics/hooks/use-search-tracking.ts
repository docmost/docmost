import { useCallback, useRef } from "react";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { useAnalyticsDisabled } from "@/ee/analytics/hooks/use-analytics-disabled";
import { trackSearch } from "@/ee/analytics/services/analytics-tracking-service";

type PendingSearch = {
  query: string;
  resultCount: number;
  spaceId?: string;
};

// track the final query on selection or close
export function useSearchTracking(spaceDisabled = false) {
  const hasSearchAnalytics = useHasFeature(Feature.WORKSPACE_ANALYTICS);
  const analyticsDisabled = useAnalyticsDisabled();
  const enabled = hasSearchAnalytics && !analyticsDisabled && !spaceDisabled;
  const pending = useRef<PendingSearch | null>(null);

  const settle = useCallback(
    (query: string, resultCount: number, spaceId?: string) => {
      const trimmed = query.trim();
      pending.current =
        enabled && trimmed.length >= 2
          ? { query: trimmed, resultCount, spaceId }
          : null;
    },
    [enabled],
  );

  const flush = useCallback(
    (clickedPageId?: string) => {
      const search = pending.current;
      pending.current = null;
      if (!enabled || !search) return;
      trackSearch({ ...search, clickedPageId }).catch(() => undefined);
    },
    [enabled],
  );

  const select = useCallback((pageId?: string) => flush(pageId), [flush]);
  const close = useCallback(() => flush(), [flush]);

  return { settle, select, close };
}
