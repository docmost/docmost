import React, { createContext, useContext, useMemo } from "react";
import { HtmlBlockScope } from "@/ee/html-block/types/html-block.types";

const HtmlBlockScopeContext = createContext<HtmlBlockScope>({});

export function HtmlBlockScopeProvider({
  shareId,
  spaceSlug,
  preloaded,
  history,
  children,
}: HtmlBlockScope & { children: React.ReactNode }) {
  const value = useMemo(
    () => ({ shareId, spaceSlug, preloaded, history }),
    [shareId, spaceSlug, preloaded, history],
  );

  return (
    <HtmlBlockScopeContext.Provider value={value}>
      {children}
    </HtmlBlockScopeContext.Provider>
  );
}

export function useHtmlBlockScope(): HtmlBlockScope {
  return useContext(HtmlBlockScopeContext);
}
