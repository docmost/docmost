import api from "@/lib/api-client";
import { PageViewType } from "@/ee/analytics/types/analytics.types";

export async function trackPageView(data: {
  pageId: string;
  type: PageViewType;
}): Promise<void> {
  await api.post("/analytics/track", data);
}

export async function trackPublicPageView(data: {
  pageId: string;
  type: PageViewType;
  spaceSlug?: string;
}): Promise<void> {
  await api.post("/analytics/track/public", data);
}

export async function trackSearch(data: {
  query: string;
  resultCount: number;
  clickedPageId?: string;
  spaceId?: string;
}): Promise<void> {
  await api.post("/analytics/track/search", data);
}
