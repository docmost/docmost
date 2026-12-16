import { useAtom } from "jotai";
import { useEffect, useRef, useState } from "react";
import { activeViewIdAtomFamily } from "@/ee/base/atoms/base-atoms";
import type { IBaseView } from "@/ee/base/types/base.types";

export function useBaseViewSelection(pageId: string, views: IBaseView[], initialViewId?: string | null) {
  const [saved, setSaved] = useAtom(activeViewIdAtomFamily(pageId));
  // Two linked embeds of one Base can open different views side by side.
  const [local, setLocal] = useState(initialViewId);
  const selected = initialViewId ? local : saved;
  const select = initialViewId ? setLocal : setSaved;
  const view = views.find((v) => v.id === selected) ?? views[0];

  useEffect(() => {
    if (view && selected !== view.id) select(view.id);
  }, [view, selected, select]);

  const appliedUrl = useRef(false);
  useEffect(() => {
    if (initialViewId || appliedUrl.current || views.length === 0) return;
    const requested = new URLSearchParams(window.location.search).get("view");
    if (views.some((v) => v.id === requested)) select(requested);
    appliedUrl.current = true;
  }, [initialViewId, select, views]);

  return { view, select };
}
