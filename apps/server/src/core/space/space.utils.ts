import { User } from '@docmost/db/types/entity.types';
import { UserRole } from '../../common/helpers/types/permission';

export function canPermanentlyDeleteSpace(user: Pick<User, 'role'>): boolean {
  return user.role === UserRole.OWNER;
}
