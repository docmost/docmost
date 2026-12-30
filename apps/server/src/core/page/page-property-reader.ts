import type { Selectable } from 'kysely';
import type { PageProperties } from '@docmost/db/types/db';
import type { User } from '@docmost/db/types/entity.types';
import type { PageAccessResult } from './page-access/page-access.utils';

export type PageProperty = Selectable<PageProperties> & {
  scope: 'page';
  isPrimary: boolean;
  people?: Pick<User, 'id' | 'name' | 'avatarUrl'>[];
};

// Implemented by the Page Properties module when it is bundled.
export abstract class PagePropertyReader {
  abstract list(
    dto: { pageId: string },
    user: User,
  ): Promise<{
    properties: PageProperty[];
    permissions: PageAccessResult;
  }>;
}
