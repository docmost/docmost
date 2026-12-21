import { Expression, sql } from 'kysely';
import { validate as isValidUUID } from 'uuid';
import { KyselyDB } from '@docmost/db/types/kysely.types';

// Stop at the closest share, even when it excludes subpages.
export function pageShareQuery(
  db: KyselyDB,
  pageId: string | Expression<string>,
  workspaceId: string | Expression<string>,
) {
  const bySlug = typeof pageId === 'string' && !isValidUUID(pageId);
  return db
    .withRecursive('page_hierarchy', (cte) =>
      cte
        .selectFrom('pages')
        .leftJoin('shares', 'shares.pageId', 'pages.id')
        .select([
          'pages.id',
          'pages.parentPageId',
          'pages.spaceId as pageSpaceId',
          'shares.id as shareId',
          sql<number>`0`.as('level'),
        ])
        .where(bySlug ? 'pages.slugId' : 'pages.id', '=', pageId)
        .where('pages.workspaceId', '=', workspaceId)
        .where('pages.deletedAt', 'is', null)
        .unionAll((union) =>
          union
            .selectFrom('pages as p')
            .innerJoin('page_hierarchy as ph', 'ph.parentPageId', 'p.id')
            .leftJoin('shares as s', 's.pageId', 'p.id')
            .select([
              'p.id',
              'p.parentPageId',
              'p.spaceId as pageSpaceId',
              's.id as shareId',
              sql<number>`ph.level + 1`.as('level'),
            ])
            .where('p.deletedAt', 'is', null)
            .whereRef('p.spaceId', '=', 'ph.pageSpaceId')
            .where('ph.shareId', 'is', null)
            .where('ph.level', '<', 25),
        ),
    )
    .with('nearest_shares', (qb) =>
      qb
        .selectFrom('page_hierarchy as ph')
        .innerJoin('shares as s', 's.id', 'ph.shareId')
        .where('s.workspaceId', '=', workspaceId)
        .whereRef('s.spaceId', '=', 'ph.pageSpaceId')
        .where('s.deletedAt', 'is', null)
        .selectAll('s')
        .select([
          'ph.level',
          // Check all shares before a file token narrows the result to one ID.
          sql<boolean>`bool_and(s.include_sub_pages IS TRUE) OVER ()`.as(
            'canInherit',
          ),
        ]),
    )
    .selectFrom('nearest_shares as s')
    .where((eb) =>
      eb.or([eb('s.level', '=', 0), eb('s.canInherit', '=', true)]),
    );
}
