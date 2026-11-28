import { User } from '@docmost/db/types/entity.types';
import { UserRole } from '../../common/helpers/types/permission';

export function canPermanentlyDeleteSpace(user: Pick<User, 'role'>): boolean {
  return user.role === UserRole.OWNER;
}

export function getSpaceAuditName(
  changes: { before?: Record<string, any>; after?: Record<string, any> } | null,
): string | null {
  const name = [changes?.before?.name, changes?.after?.name].find(
    (value) => typeof value === 'string',
  );
  return typeof name === 'string' ? name : null;
}
