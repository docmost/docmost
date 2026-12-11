import type { QueryClient } from "@tanstack/react-query";
import type { SystemPagePropertyType } from "./page-property.types";

export function refreshSystemPageProperties(
  client: QueryClient,
  source: SystemPagePropertyType,
  pageId?: string,
) {
  return client.invalidateQueries({
    queryKey: ["page-properties"],
    predicate: ({ queryKey, state }) =>
      (!pageId || queryKey[2] === pageId) &&
      (state.data === undefined ||
        (Array.isArray(state.data) &&
          state.data.some((field) => field.type === source))),
  });
}
