import type { IPage } from "@/features/page/types/page.types";

export type TreePage = Pick<
  IPage,
  | "id"
  | "slugId"
  | "title"
  | "icon"
  | "position"
  | "updatedAt"
  | "spaceId"
  | "parentPageId"
  | "hasChildren"
  | "isBase"
>;

export type SpaceTreeNode = {
  id: string;
  slugId: string;
  name: string;
  icon?: string;
  coverPhoto?: string | null;
  position: string;
  updatedAt?: Date;
  spaceId: string;
  parentPageId: string;
  hasChildren: boolean;
  isBase?: boolean;
  canEdit?: boolean;
  children: SpaceTreeNode[];
};
