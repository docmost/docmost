import { createContext } from "react";

// Set while a space's home page is shown at the space URL.
export const SpaceHomeContext = createContext<{
  pageId: string;
  spaceId: string;
} | null>(null);
