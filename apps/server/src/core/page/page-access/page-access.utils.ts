import { UserRole } from '../../../common/helpers/types/permission';
import {
  DEFAULT_PAGE_ANALYTICS_ACCESS,
  PageAnalyticsAccessLevel,
} from '../../workspace/workspace.constants';

export type PageAccessResult = {
  canEdit: boolean;
  hasRestriction: boolean;
  isSpaceAdmin: boolean;
};

export type PageAnalyticsAccess = {
  canEdit: boolean;
  licensed: boolean;
  settings?: {
    disabled?: boolean;
    pageAccess?: PageAnalyticsAccessLevel;
  } | null;
  isSpaceAdmin: boolean;
  workspaceRole?: string | null;
};

export function canViewPageAnalytics(access: PageAnalyticsAccess): boolean {
  const { canEdit, licensed, settings, isSpaceAdmin, workspaceRole } = access;
  if (!licensed || settings?.disabled) return false;

  switch (settings?.pageAccess ?? DEFAULT_PAGE_ANALYTICS_ACCESS) {
    case 'everyone':
      return true;
    case 'editors':
      return canEdit;
    case 'admins':
      return (
        canEdit &&
        (isSpaceAdmin ||
          workspaceRole === UserRole.OWNER ||
          workspaceRole === UserRole.ADMIN)
      );
    default:
      return false;
  }
}
