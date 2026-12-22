import type { Expression } from 'kysely';
import type { KyselyDB } from '@docmost/db/types/kysely.types';

// A restriction above the share root still applies to the shared page.
export function restrictedAncestorQuery(
  db: KyselyDB,
  pageId: string | Expression<string>,
) {
  return db
    .withRecursive('ancestors', (qb) =>
      qb
        .selectFrom('pages')
        .select(['pages.id as ancestorId', 'pages.parentPageId'])
        .where('pages.id', '=', pageId)
        .union((eb) =>
          eb
            .selectFrom('pages')
            .innerJoin('ancestors', 'ancestors.parentPageId', 'pages.id')
            .select(['pages.id as ancestorId', 'pages.parentPageId']),
        ),
    )
    .selectFrom('ancestors')
    .innerJoin('pageAccess', 'pageAccess.pageId', 'ancestors.ancestorId')
    .select('pageAccess.id');
}
