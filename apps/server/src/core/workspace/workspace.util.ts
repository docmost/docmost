import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../common/helpers/types/permission';
import {
  SUPPORTED_LOCALES,
  WorkspaceUserListStatus,
} from './workspace.constants';
import { collapseBlankLines, stripLinks } from '../../common/helpers';

export function isAdminActingOnOwner(
  authUserRole: string,
  targetRole: string,
): boolean {
  return authUserRole === UserRole.ADMIN && targetRole === UserRole.OWNER;
}

// without manage rights only active users are listed
export function resolveWorkspaceUserListStatus(
  status: WorkspaceUserListStatus | undefined,
  canManageMembers: boolean,
): WorkspaceUserListStatus {
  if (canManageMembers) {
    return status ?? 'active';
  }
  if (status === 'deactivated' || status === 'deleted') {
    throw new ForbiddenException();
  }
  return 'active';
}

export type PageEditMode = 'read' | 'edit';

export function getWorkspaceDefaultPageEditMode(
  workspace: { settings?: unknown } | null | undefined,
): PageEditMode | undefined {
  const settings = (workspace?.settings ?? {}) as {
    defaultPageEditMode?: unknown;
  };
  const mode = settings.defaultPageEditMode;
  if (mode === 'read' || mode === 'edit') {
    return mode;
  }
  return undefined;
}

export function getWorkspaceDefaultLocale(
  workspace: { settings?: unknown } | null | undefined,
): string | undefined {
  const settings = (workspace?.settings ?? {}) as {
    defaultLocale?: unknown;
  };
  const locale = settings.defaultLocale;
  if (typeof locale === 'string' && SUPPORTED_LOCALES.includes(locale)) {
    return locale;
  }
  return undefined;
}

export function normalizeInvitationMessage(
  message?: string | null,
): string | null {
  if (!message) return null;
  const normalized = collapseBlankLines(
    stripLinks(message.replace(/\r\n?/g, '\n'))
      .replace(/[ \t]+/g, ' ')
      .replace(/ ?\n ?/g, '\n'),
  ).trim();
  return normalized || null;
}

export function seatLimitReachedMessage(limit: number, used: number): string {
  const verb = used === 1 ? 'is' : 'are';
  return `Your Starter license has ${limit} seats and ${used} ${verb} in use, including pending invitations. Deactivate a member or revoke an invitation to free a seat.`;
}
