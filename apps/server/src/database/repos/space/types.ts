import { User } from '@docmost/db/types/entity.types';

export type SpaceArchivedBy = Pick<User, 'id' | 'name' | 'avatarUrl'>;

export interface UserSpaceRole {
  userId: string;
  role: string;
}

interface SpaceUserInfo {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  type: 'user';
}

interface SpaceGroupInfo {
  id: string;
  name: string;
  isDefault: boolean;
  memberCount: number;
  type: 'group';
}

export type MemberInfo = SpaceUserInfo | SpaceGroupInfo;

export type UserSpaceIdsOptions = {
  excludeArchived?: boolean;
  keepArchivedSpaceId?: string; // with excludeArchived: still keep this space
};

export type UserSpaceAccessRow = {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  archivedAt: Date | null;
  isPersonal: boolean;
  roles: string[];
  isDirect: boolean;
  groups: { id: string; name: string }[];
};

export type GroupSpaceRow = {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  archivedAt: Date | null;
  role: string;
};
