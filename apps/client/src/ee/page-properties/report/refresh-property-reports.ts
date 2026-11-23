import type { QueryClient } from "@tanstack/react-query";

// Keep one refresh in flight and repeat it once if another edit committed
// during the read. Broad reports can take several seconds.
const refreshing = new WeakMap<QueryClient, { dirty: boolean }>();

export async function refreshPropertyReports(client: QueryClient) {
  const pending = refreshing.get(client);
  if (pending) {
    pending.dirty = true;
    return;
  }
  const state = { dirty: false };
  refreshing.set(client, state);
  try {
    do {
      state.dirty = false;
      await client.invalidateQueries({ queryKey: ["page-property-report"] });
    } while (state.dirty);
  } finally {
    refreshing.delete(client);
  }
}
