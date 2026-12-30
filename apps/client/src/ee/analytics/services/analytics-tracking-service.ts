import api from "@/lib/api-client";

export async function trackSearch(data: {
  query: string;
  resultCount: number;
  clickedPageId?: string;
  spaceId?: string;
}): Promise<void> {
  await api.post("/analytics/track/search", data);
}
