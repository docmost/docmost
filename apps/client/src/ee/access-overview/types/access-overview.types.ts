export type IAccessSpace = {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  archivedAt: string | null;
  isPersonal?: boolean;
  role: string;
};

export type IMemberAccessSpace = IAccessSpace & {
  isDirect: boolean;
  groups: { id: string; name: string }[];
};

export type IMemberAccessGroup = {
  id: string;
  name: string;
  isDefault: boolean;
  memberCount: number;
  spaceCount: number;
};

export type IMemberAccessSummary = {
  spaceCount: number;
  groupCount: number;
};

export type IGroupAccessSummary = {
  spaceCount: number;
  memberCount: number;
};
