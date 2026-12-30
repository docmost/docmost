import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBaseQuery } from "@/ee/base/queries/base-query";
import { visitPage } from "@/features/page/services/page-service";
import { RECENTLY_VIEWED_PAGES_KEY } from "@/features/page/queries/page-query";
import type { IPage } from "@/features/page/types/page.types";
import type { ISpace } from "@/features/space/types/space.types";

export function usePageVisit(
  routeId: string,
  page: Pick<IPage, "id" | "isBase" | "deletedAt" | "isImporting"> | undefined,
  space: Pick<ISpace, "archivedAt" | "deletedAt"> | undefined,
) {
  const client = useQueryClient();
  const visit = useRef({ routeId, recorded: false });
  const active =
    page &&
    !page.deletedAt &&
    !page.isImporting &&
    space &&
    !space.archivedAt &&
    !space.deletedAt;
  const base = useBaseQuery(active && page.isBase ? page.id : undefined);
  const pageId = active && (!page.isBase || base.isSuccess) ? page.id : undefined;

  useEffect(() => {
    if (visit.current.routeId !== routeId) {
      visit.current = { routeId, recorded: false };
    }
    if (!pageId || visit.current.recorded) return;
    visit.current.recorded = true;

    visitPage(pageId)
      .then(() => client.resetQueries({ queryKey: RECENTLY_VIEWED_PAGES_KEY }))
      .catch(() => undefined);
  }, [routeId, pageId, client]);
}
