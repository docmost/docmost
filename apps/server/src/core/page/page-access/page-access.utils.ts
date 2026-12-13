import { UserRole } from '../../../common/helpers/types/permission';

export type PageAnalyticsAccess = {
  canEdit: boolean;
  licensed: boolean;
  settings?: { disabled?: boolean; restrictToAdmins?: boolean } | null;
  isSpaceAdmin: boolean;
  workspaceRole?: string | null;
};

export function canViewPageAnalytics(access: PageAnalyticsAccess): boolean {
  const { canEdit, licensed, settings, isSpaceAdmin, workspaceRole } = access;
  return (
    canEdit &&
    licensed &&
    settings?.disabled !== true &&
    (settings?.restrictToAdmins !== true ||
      isSpaceAdmin ||
      workspaceRole === UserRole.OWNER ||
      workspaceRole === UserRole.ADMIN)
  );
}
