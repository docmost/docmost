import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '../../types/kysely.types';
import { dbOrTx, executeTx } from '../../utils';
import {
  InsertablePage,
  Page,
  UpdatablePage,
  User,
} from '@docmost/db/types/entity.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import {
  executeWithCursorPagination,
  limitToCursorPage,
} from '@docmost/db/pagination/cursor-pagination';
import { validate as isValidUUID } from 'uuid';
import {
  AliasedExpression,
  ExpressionBuilder,
  OperationNodeSource,
  sql,
  UpdateResult,
} from 'kysely';
import { DB } from '@docmost/db/types/db';
import type { DbInterface } from '@docmost/db/types/db.interface';
import { jsonArrayFrom, jsonObjectFrom } from 'kysely/helpers/postgres';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventName } from '../../../common/events/event.contants';
import type { RecentlyUpdatedDto } from '../../../core/page/dto/recently-updated.dto';
import { recentlyUpdatedFilter } from './recently-updated-filter';
import { PagePermissionRepo } from './page-permission.repo';
import { UserRecentPageActivity } from '../../../core/user/user.types';
import {
  mergeAttributions,
  type PageAttribution,
} from '../../../collaboration/page-edit-source';

// Only this write's credits. The database merges them with earlier saves.
type HistoryEdit = { pendingHistoryAttributions?: PageAttribution[] };

// Also used by the standalone collaboration server, which does not load EeModule.
let pageImportStatus: (
  eb: ExpressionBuilder<DbInterface, 'pages'>,
) => AliasedExpression<boolean, 'isImporting'>;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  pageImportStatus = require('../../../ee/page-import-status').pageImportStatus;
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
  pageImportStatus = () => sql<boolean>`false`.as('isImporting');
}

@Injectable()
export class PageRepo {
  private static readonly PAGE_VISIT_LIMIT = 25;

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private spaceMemberRepo: SpaceMemberRepo,
    private eventEmitter: EventEmitter2,
    private readonly pagePermissionRepo: PagePermissionRepo,
  ) {}

  private baseFields: Array<keyof Page> = [
    'id',
    'slugId',
    'title',
    'icon',
    'coverPhoto',
    'coverPosition',
    'coverAttribution',
    'position',
    'parentPageId',
    'creatorId',
    'lastUpdatedById',
    'spaceId',
    'workspaceId',
    'isLocked',
    'isBase',
    'createdAt',
    'updatedAt',
    'deletedAt',
    'contributorIds',
  ];

  async findById(
    pageId: string,
    opts?: {
      includeContent?: boolean;
      includeRevision?: boolean;
      includeContentForEditCheck?: boolean;
      includeImportStatus?: boolean;
      includeTextContent?: boolean;
      includeYdoc?: boolean;
      includeSpace?: boolean;
      includeCreator?: boolean;
      includeLastUpdatedBy?: boolean;
      includeContributors?: boolean;
      includeDeletedBy?: boolean;
      includeHasChildren?: boolean;
      withLock?: boolean;
      trx?: KyselyTransaction;
    },
  ): Promise<
    Page & { hasStoredYdoc?: boolean; revision?: string; isImporting?: boolean }
  > {
    const db = dbOrTx(this.db, opts?.trx);

    let query = db
      .selectFrom('pages')
      .select(this.baseFields)
      .$if(opts?.includeContent, (qb) => qb.select('content'))
      // Short-lived comparison token. Even writes that preserve updatedAt change xmin.
      .$if(opts?.includeRevision, (qb) =>
        qb.select(sql<string>`pages.xmin::text`.as('revision')),
      )
      .$if(opts?.includeContentForEditCheck, (qb) =>
        qb.select(sql<boolean>`ydoc is not null`.as('hasStoredYdoc'))
          .$if(!opts.includeContent, (qb) =>
            // Only legacy documents and marked elements need a JSON fidelity check.
            qb.select(sql<Page['content']>`case
              when ydoc is null or content @? 'strict $.** ? (@.type != "text" && exists(@.marks[0]))'
              then content end`.as('content')),
          ),
      )
      .$if(opts?.includeYdoc, (qb) => qb.select('ydoc'))
      // Read the checkpoint and the body in the same database snapshot.
      .$if(opts?.includeImportStatus, (qb) =>
        qb.select(pageImportStatus),
      )
      .$if(opts?.includeTextContent, (qb) => qb.select('textContent'))
      .$if(opts?.includeHasChildren, (qb) =>
        qb.select((eb) => this.withHasChildren(eb)),
      );

    if (opts?.includeCreator) {
      query = query.select((eb) => this.withCreator(eb));
    }

    if (opts?.includeLastUpdatedBy) {
      query = query.select((eb) => this.withLastUpdatedBy(eb));
    }

    if (opts?.includeContributors) {
      query = query.select((eb) => this.withContributors(eb));
    }

    if (opts?.includeDeletedBy) {
      query = query.select((eb) => this.withDeletedBy(eb));
    }

    if (opts?.includeSpace) {
      query = query.select((eb) => this.withSpace(eb));
    }

    if (opts?.withLock && opts?.trx) {
      query = query.forUpdate();
    }

    if (isValidUUID(pageId)) {
      query = query.where('id', '=', pageId);
    } else {
      query = query.where('slugId', '=', pageId);
    }

    return query.executeTakeFirst();
  }

  async findManyByIds(
    pageIds: string[],
    opts?: {
      trx?: KyselyTransaction;
      workspaceId?: string;
    },
  ): Promise<Page[]> {
    if (pageIds.length === 0) return [];
    const db = dbOrTx(this.db, opts?.trx);

    let query = db
      .selectFrom('pages')
      .select(this.baseFields)
      .where('id', 'in', pageIds);

    if (opts?.workspaceId) {
      query = query
        .where('workspaceId', '=', opts.workspaceId)
        .where('deletedAt', 'is', null);
    }

    return query.execute();
  }

  async updatePage(
    updatablePage: UpdatablePage & HistoryEdit,
    pageId: string,
    trx?: KyselyTransaction,
  ) {
    return this.updatePages(updatablePage, [pageId], trx);
  }

  async findOverdueHistory(opts: {
    fastCutoff: Date;
    cutoff: Date;
    fastThreshold: number;
    after?: { id: string; updatedAt: Date };
    limit: number;
  }) {
    const { after } = opts;
    return this.db
      .selectFrom('pageHistoryPending')
      .select(['pageId as id', 'updatedAt'])
      .where('updatedAt', '<=', opts.fastCutoff)
      .where((eb) =>
        eb.or([
          eb('updatedAt', '<=', opts.cutoff),
          sql<boolean>`updated_at - page_created_at < ${opts.fastThreshold} * interval '1 millisecond'`,
        ]),
      )
      .$if(!!after, (qb) =>
        qb.where(
          sql<boolean>`(updated_at, page_id) > (${after.updatedAt}, ${after.id})`,
        ),
      )
      .orderBy('updatedAt')
      .orderBy('pageId')
      .limit(opts.limit)
      .execute();
  }

  // The recorder holds the page lock until the snapshot and this delete commit.
  async takePendingAttributions(
    pageId: string,
    trx: KyselyTransaction,
  ): Promise<PageAttribution[]> {
    const pending = await trx
      .deleteFrom('pageHistoryPending')
      .where('pageId', '=', pageId)
      .returning('attributions')
      .executeTakeFirst();
    return (pending?.attributions as PageAttribution[]) ?? [];
  }

  // Both writers and recorders lock the page before its pending row. Use the
  // actual saved timestamps and merge distinct credits in first-seen order.
  private writeWithAttributions(
    write: OperationNodeSource,
    edits: PageAttribution[],
    db: KyselyDB,
    returnPage = false,
  ) {
    const credits = edits.length > 1 ? mergeAttributions(null, edits) : edits;
    const pending = sql`
      insert into page_history_pending (page_id, attributions, page_created_at, updated_at)
      select id, ${JSON.stringify(credits)}::text::jsonb, created_at, updated_at from saved
      on conflict (page_id) do update set
        updated_at = excluded.updated_at,
        attributions = case
          when page_history_pending.attributions = excluded.attributions then excluded.attributions
          else (
            select jsonb_agg(entry order by first_seen) from (
              select entry, min(pos) as first_seen
              from jsonb_array_elements(page_history_pending.attributions || excluded.attributions)
                with ordinality as edits(entry, pos)
              group by entry
            ) unique_edits
          )
        end
    `;
    return returnPage
      ? sql<Page>`with saved as (${write}), pending as (${pending}) select * from saved`.execute(
          db,
        )
      : sql<Page>`with saved as (${write}) ${pending}`.execute(db);
  }

  async saveYdocState(pageId: string, ydoc: Buffer, trx?: KyselyTransaction) {
    await dbOrTx(this.db, trx)
      .updateTable('pages')
      .set({ ydoc })
      .where(isValidUUID(pageId) ? 'id' : 'slugId', '=', pageId)
      .where('ydoc', 'is distinct from', ydoc)
      .executeTakeFirst();
  }

  async updatePages(
    data: UpdatablePage & HistoryEdit,
    pageIds: string[],
    trx?: KyselyTransaction,
  ) {
    const db = dbOrTx(this.db, trx);
    const { pendingHistoryAttributions, ...updatePageData } = data;
    const update = db
      .updateTable('pages')
      // a caller's updatedAt wins, so saves that aren't edits can keep it
      .set({ updatedAt: new Date(), ...updatePageData })
      .where(
        pageIds.some((pageId) => !isValidUUID(pageId)) ? 'slugId' : 'id',
        'in',
        pageIds,
      );

    let result: UpdateResult;
    if (pendingHistoryAttributions) {
      const saved = await this.writeWithAttributions(
        update.returning(['id', 'createdAt', 'updatedAt']),
        pendingHistoryAttributions,
        db,
      );
      result = new UpdateResult(saved.numAffectedRows, undefined);
    } else {
      result = await update.executeTakeFirst();
    }

    this.eventEmitter.emit(EventName.PAGE_UPDATED, {
      pageIds: pageIds,
      workspaceId: updatePageData.workspaceId,
    });

    return result;
  }

  async lockPageHierarchySpaces(
    spaceIds: string[],
    trx: KyselyTransaction,
  ): Promise<void> {
    const sortedSpaceIds = [...new Set(spaceIds)].sort();

    for (const spaceId of sortedSpaceIds) {
      await sql`
        SELECT pg_advisory_xact_lock(
          hashtext('page-hierarchy'),
          hashtext(${spaceId})
        )
      `.execute(trx);
    }
  }

  async insertPage(
    data: InsertablePage & HistoryEdit,
    trx?: KyselyTransaction,
  ): Promise<Page> {
    const db = dbOrTx(this.db, trx);
    const { pendingHistoryAttributions, ...insertablePage } = data;
    const insert = db
      .insertInto('pages')
      .values(insertablePage)
      .returning(this.baseFields);
    let result: Page;
    if (pendingHistoryAttributions) {
      const saved = await this.writeWithAttributions(
        insert,
        pendingHistoryAttributions,
        db,
        true,
      );
      result = saved.rows[0];
    } else {
      result = await insert.executeTakeFirstOrThrow();
    }

    this.eventEmitter.emit(EventName.PAGE_CREATED, {
      pageIds: [result.id],
      workspaceId: result.workspaceId,
    });

    return result;
  }

  async insertPageCopies(
    pages: InsertablePage[],
    edit: PageAttribution | undefined,
    trx: KyselyTransaction,
  ) {
    // Keep each statement below PostgreSQL's parameter limit, even for large trees.
    const batchSize = 1000;
    for (let i = 0; i < pages.length; i += batchSize) {
      const insert = trx
        .insertInto('pages')
        .values(pages.slice(i, i + batchSize));
      if (edit) {
        await this.writeWithAttributions(
          insert.returning(['id', 'createdAt', 'updatedAt']),
          [edit],
          trx,
        );
      } else {
        await insert.execute();
      }
    }
  }

  async deletePage(pageId: string): Promise<void> {
    let query = this.db.deleteFrom('pages');

    if (isValidUUID(pageId)) {
      query = query.where('id', '=', pageId);
    } else {
      query = query.where('slugId', '=', pageId);
    }

    await query.execute();
  }

  async removePage(
    pageId: string,
    deletedById: string,
    workspaceId: string,
  ): Promise<void> {
    const currentDate = new Date();

    const descendants = await this.db
      .withRecursive('page_descendants', (db) =>
        db
          .selectFrom('pages')
          .select(['id'])
          .where('id', '=', pageId)
          .where('deletedAt', 'is', null)
          .unionAll((exp) =>
            exp
              .selectFrom('pages as p')
              .select(['p.id'])
              .innerJoin('page_descendants as pd', 'pd.id', 'p.parentPageId')
              .where('p.deletedAt', 'is', null),
          ),
      )
      .selectFrom('page_descendants')
      .selectAll()
      .execute();

    const pageIds = descendants.map((d) => d.id);

    if (pageIds.length > 0) {
      await executeTx(this.db, async (trx) => {
        await trx
          .updateTable('pages')
          .set({
            deletedById: deletedById,
            deletedAt: currentDate,
          })
          .where('id', 'in', pageIds)
          .where('deletedAt', 'is', null)
          .execute();

        await trx.deleteFrom('shares').where('pageId', 'in', pageIds).execute();
        await trx
          .deleteFrom('baseViewShares')
          .where('pageId', 'in', pageIds)
          .execute();

        await trx
          .updateTable('spaces')
          .set({ homePageId: null })
          .where('homePageId', 'in', pageIds)
          .execute();
      });

      this.eventEmitter.emit(EventName.PAGE_SOFT_DELETED, {
        pageIds: pageIds,
        workspaceId,
      });
    }
  }

  async restorePage(pageId: string, workspaceId: string): Promise<void> {
    const pageIds = await this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .execute(async (trx) => {
        const root = await trx
          .selectFrom('pages')
          .select(['id', 'parentPageId', 'spaceId'])
          .where('id', '=', pageId)
          .where('workspaceId', '=', workspaceId)
          .forUpdate()
          .executeTakeFirst();
        if (!root) return [];

        if (root.parentPageId) {
          const parent = await trx
            .selectFrom('pages')
            .select(['deletedAt', 'spaceId'])
            .where('id', '=', root.parentPageId)
            .executeTakeFirst();
          if (!parent || parent.deletedAt || parent.spaceId !== root.spaceId) {
            await this.pagePermissionRepo.preserveRestrictionsOnDetach(
              [pageId],
              trx,
            );
            await trx
              .updateTable('pages')
              .set({ parentPageId: null })
              .where('id', '=', pageId)
              .execute();
          }
        }

        const restored = await trx
          .withRecursive('page_descendants', (db) =>
            db
              .selectFrom('pages')
              .select(['id', 'spaceId'])
              .where('id', '=', pageId)
              .unionAll((exp) =>
                exp
                  .selectFrom('pages as p')
                  .select(['p.id', 'p.spaceId'])
                  .innerJoin(
                    'page_descendants as pd',
                    'pd.id',
                    'p.parentPageId',
                  )
                  .whereRef('p.spaceId', '=', 'pd.spaceId')
                  .where('p.workspaceId', '=', workspaceId),
              ),
          )
          .updateTable('pages')
          .set({ deletedById: null, deletedAt: null })
          .where('id', 'in', (eb) =>
            eb.selectFrom('page_descendants').select('id'),
          )
          .returning('id')
          .execute();
        return restored.map((p) => p.id);
      });
    if (pageIds.length) {
      this.eventEmitter.emit(EventName.PAGE_RESTORED, { pageIds, workspaceId });
    }
  }

  async getRecentPagesInSpace(
    spaceId: string,
    userId: string,
    pagination: PaginationOptions,
  ) {
    const hasRestrictions =
      await this.pagePermissionRepo.hasRestrictedPagesInSpace(spaceId);

    const query = this.db
      .selectFrom('pages')
      .select(this.baseFields)
      .select((eb) => [this.withSpace(eb), this.withLastUpdatedBy(eb)])
      .where('spaceId', '=', spaceId)
      .where('deletedAt', 'is', null)
      .$if(hasRestrictions, (qb) =>
        qb.where(this.pagePermissionRepo.canUserAccessPageExpression(userId)),
      );

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'updatedAt', direction: 'desc' },
        { expression: 'id', direction: 'desc' },
      ],
      parseCursor: (cursor) => ({
        updatedAt: new Date(cursor.updatedAt),
        id: cursor.id,
      }),
    });
  }

  private accessiblePagesForVisits(userId: string, workspaceId: string) {
    return this.db
      .selectFrom('pages')
      .where('pages.workspaceId', '=', workspaceId)
      .where('pages.deletedAt', 'is', null)
      .where(
        'pages.spaceId',
        'in',
        this.spaceMemberRepo.getUserSpaceIdsQuery(userId, {
          excludeArchived: true,
        }),
      )
      .where(
        this.pagePermissionRepo.canUserAccessPageExpression(userId, workspaceId),
      );
  }

  async recordPageVisit(userId: string, workspaceId: string, pageId: string) {
    await this.db
      .insertInto('pageVisits')
      .columns(['userId', 'pageId'])
      .expression(
        this.accessiblePagesForVisits(userId, workspaceId)
          .where('pages.id', '=', pageId)
          .select([
            sql<string>`${userId}::uuid`.as('userId'),
            'pages.id as pageId',
          ]),
      )
      .onConflict((oc) =>
        oc.columns(['userId', 'pageId']).doUpdateSet((eb) => ({
          visitedAt: eb.ref('excluded.visitedAt'),
        })),
      )
      .execute();
  }

  async trimPageVisits(since?: Date): Promise<Date> {
    // Without a saved cutoff, catch up on overflow across all users.
    const users = since
      ? sql`SELECT DISTINCT user_id FROM page_visits WHERE visited_at >= ${since}`
      : sql`SELECT user_id FROM page_visits
            GROUP BY user_id HAVING count(*) > ${PageRepo.PAGE_VISIT_LIMIT}`;

    // Lock only excess visits. Skip rows held by another worker or a revisit.
    const { rows } = await sql<{ nextSince: Date }>`
      WITH excess AS (
        SELECT v.user_id, v.page_id
        FROM (${users}) u
        CROSS JOIN LATERAL (
          SELECT page_id, visited_at
          FROM page_visits
          WHERE user_id = u.user_id
          ORDER BY visited_at DESC, page_id DESC
          OFFSET ${PageRepo.PAGE_VISIT_LIMIT}
        ) stale
        JOIN page_visits v USING (user_id, page_id, visited_at)
        FOR UPDATE OF v SKIP LOCKED
      ), trimmed AS (
        DELETE FROM page_visits v USING excess e
        WHERE v.user_id = e.user_id AND v.page_id = e.page_id
      )
      SELECT statement_timestamp() - interval '1 minute' AS next_since
    `.execute(this.db);

    // Overlap runs to include visits still committing when the query started.
    return rows[0].nextSince;
  }

  async getRecentlyViewedPages(userId: string, workspaceId: string) {
    return this.accessiblePagesForVisits(userId, workspaceId)
      .innerJoin('pageVisits', 'pageVisits.pageId', 'pages.id')
      .select([
        'pages.id',
        'pages.slugId',
        'pages.title',
        'pages.icon',
        'pages.isBase',
        'pageVisits.visitedAt',
      ])
      .select((eb) => this.withSpace(eb))
      .where('pageVisits.userId', '=', userId)
      .orderBy('pageVisits.visitedAt', 'desc')
      .orderBy('pageVisits.pageId', 'desc')
      .limit(PageRepo.PAGE_VISIT_LIMIT)
      .execute();
  }

  async getRecentlyUpdatedPages(userId: string, workspaceId: string, options: RecentlyUpdatedDto) {
    const hasNamedSpaces = options.spaceIds.length > 0;
    if ((options.scope === 'spaces') !== hasNamedSpaces) return [];

    return this.db
      .selectFrom('pages')
      .innerJoin('spaces', 'spaces.id', 'pages.spaceId')
      .leftJoin('users', (join) => join
        .onRef('users.id', '=', 'pages.lastUpdatedById')
        .onRef('users.workspaceId', '=', 'pages.workspaceId'))
      .select([
        'pages.id', 'pages.slugId', 'pages.title', 'pages.icon', 'pages.isBase',
        'pages.updatedAt', 'spaces.slug as spaceSlug', 'spaces.name as spaceName',
        'users.name as lastEditorName', 'users.avatarUrl as lastEditorAvatarUrl',
      ])
      .where('pages.workspaceId', '=', workspaceId)
      .whereRef('spaces.workspaceId', '=', 'pages.workspaceId')
      .where('pages.deletedAt', 'is', null)
      .where('spaces.deletedAt', 'is', null)
      .where('pages.spaceId', 'in', this.spaceMemberRepo.getUserSpaceIdsQuery(userId, {
        excludeArchived: true,
        keepArchivedSpaceId: options.spaceId,
      }))
      .where(this.pagePermissionRepo.canUserAccessPageExpression(userId))
      .where((eb) => recentlyUpdatedFilter(eb, options))
      .orderBy('pages.updatedAt', 'desc')
      .orderBy('pages.id', 'desc')
      .limit(options.limit)
      .execute();
  }

  async getRecentPages(userId: string, pagination: PaginationOptions) {
    const userSpaceIds = this.spaceMemberRepo.getUserSpaceIdsQuery(userId, {
      excludeArchived: true,
    });
    const paging = {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'updatedAt', direction: 'desc' },
        { expression: 'id', direction: 'desc' },
      ],
      parseCursor: (cursor: { updatedAt: string; id: string }) => ({
        updatedAt: new Date(cursor.updatedAt),
        id: cursor.id,
      }),
    } as const;

    // Enough pages from each space to fill the list on its own.
    const recentPageIds = this.db
      .selectFrom(
        sql<{ id: string }>`unnest(array${userSpaceIds})`.as<'space'>(
          sql`space(id)`,
        ),
      )
      .innerJoinLateral(
        (eb) =>
          limitToCursorPage(
            eb
              .selectFrom('pages')
              .select(['pages.id', 'pages.updatedAt'])
              .whereRef('pages.spaceId', '=', 'space.id')
              .where('pages.deletedAt', 'is', null)
              .where(this.pagePermissionRepo.canUserAccessPageExpression(userId)),
            paging,
          ).as('recent'),
        (join) => join.onTrue(),
      )
      .select('recent.id');

    const query = this.db
      .selectFrom('pages')
      .select(this.baseFields)
      .select((eb) => [this.withSpace(eb), this.withLastUpdatedBy(eb)])
      .where('id', 'in', recentPageIds);

    return executeWithCursorPagination(query, paging);
  }

  async getCreatedByPages(creatorId: string, requestingUserId: string, pagination: PaginationOptions, spaceId?: string) {
    const direction = pagination.beforeCursor ? 'asc' : 'desc';
    let createdPages = this.db
      .selectFrom('pages')
      .select(this.baseFields)
      .where('creatorId', '=', creatorId)
      .where('deletedAt', 'is', null)
      .orderBy('updatedAt', direction)
      .orderBy('id', direction);

    if (spaceId) {
      createdPages = createdPages.where('spaceId', '=', spaceId);
    } else {
      const userSpaceIds = this.spaceMemberRepo.getUserSpaceIdsQuery(
        requestingUserId,
        { excludeArchived: true },
      );
      createdPages = createdPages.where('spaceId', 'in', userSpaceIds);
    }

    const query = this.db
      .selectFrom(createdPages.as('pages'))
      .selectAll('pages')
      .select((eb) => this.withSpace(eb))
      .where(
        this.pagePermissionRepo.canUserAccessPageExpression(requestingUserId),
      );

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'updatedAt', direction: 'desc' },
        { expression: 'id', direction: 'desc' },
      ],
      parseCursor: (cursor) => ({
        updatedAt: new Date(cursor.updatedAt),
        id: cursor.id,
      }),
    });
  }

  async getRecentPagesByUser(
    userId: string,
    viewerId: string,
    workspaceId: string,
    pagination: PaginationOptions,
  ) {
    const editedByUser = sql`pages.last_updated_by_id = ${userId} and (pages.creator_id is distinct from ${userId} or pages.updated_at > pages.created_at)`;

    const baseQuery = this.db
      .selectFrom('pages')
      .select(['id', 'slugId', 'title', 'icon', 'isBase', 'spaceId'])
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom('spaces')
            .select(['spaces.id', 'spaces.name', 'spaces.slug', 'spaces.logo'])
            .whereRef('spaces.id', '=', 'pages.spaceId'),
        ).as('space'),
      )
      .select(
        sql<UserRecentPageActivity>`case when ${editedByUser} then 'edited' else 'created' end`.as(
          'activity',
        ),
      )
      .select(
        sql<Date>`case when ${editedByUser} then pages.updated_at else pages.created_at end`.as(
          'activityAt',
        ),
      )
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null)
      .where((eb) =>
        eb.or([
          eb('creatorId', '=', userId),
          eb('lastUpdatedById', '=', userId),
        ]),
      )
      .where(
        'spaceId',
        'in',
        this.spaceMemberRepo.getUserSpaceIdsQuery(viewerId, {
          excludeArchived: true,
        }),
      )
      .where(this.pagePermissionRepo.canUserAccessPageExpression(viewerId));

    const query = this.db.selectFrom(baseQuery.as('sub')).selectAll('sub');

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'sub.activityAt', direction: 'desc', key: 'activityAt' },
        { expression: 'sub.id', direction: 'desc', key: 'id' },
      ],
      parseCursor: (cursor) => ({
        activityAt: new Date(cursor.activityAt),
        id: cursor.id,
      }),
    });
  }

  async getDeletedPagesInSpace(
    spaceId: string,
    userId: string,
    pagination: PaginationOptions,
  ) {
    const hasRestrictions =
      await this.pagePermissionRepo.hasRestrictedPagesInSpace(spaceId);

    const query = this.db
      .selectFrom('pages')
      .select(this.baseFields)
      .select('content')
      .select((eb) => this.withSpace(eb))
      .select((eb) => this.withDeletedBy(eb))
      .where('spaceId', '=', spaceId)
      .where('deletedAt', 'is not', null)
      // Only include pages that are either root pages (no parent) or whose parent is not deleted
      // This prevents showing orphaned pages when their parent has been soft-deleted
      .where((eb) =>
        eb.or([
          eb('parentPageId', 'is', null),
          eb.not(
            eb.exists(
              eb
                .selectFrom('pages as parent')
                .select('parent.id')
                .where('parent.id', '=', eb.ref('pages.parentPageId'))
                .where('parent.deletedAt', 'is not', null),
            ),
          ),
        ]),
      )
      .$if(hasRestrictions, (qb) =>
        qb.where(this.pagePermissionRepo.canUserAccessPageExpression(userId)),
      );

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'deletedAt', direction: 'desc' },
        { expression: 'id', direction: 'desc' },
      ],
      parseCursor: (cursor) => ({
        deletedAt: new Date(cursor.deletedAt),
        id: cursor.id,
      }),
    });
  }

  withSpace(
    eb: ExpressionBuilder<DB, 'pages'>,
    opts?: { includeArchivedAt?: boolean },
  ) {
    return jsonObjectFrom(
      eb
        .selectFrom('spaces')
        .select(['spaces.id', 'spaces.name', 'spaces.slug'])
        .$if(Boolean(opts?.includeArchivedAt), (qb) =>
          qb.select('spaces.archivedAt'),
        )
        .whereRef('spaces.id', '=', 'pages.spaceId'),
    ).as('space');
  }

  withCreator(eb: ExpressionBuilder<DB, 'pages'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'pages.creatorId'),
    ).as('creator');
  }

  withLastUpdatedBy(eb: ExpressionBuilder<DB, 'pages'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'pages.lastUpdatedById'),
    ).as('lastUpdatedBy');
  }

  withDeletedBy(eb: ExpressionBuilder<DB, 'pages'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'pages.deletedById'),
    ).as('deletedBy');
  }

  withContributors(eb: ExpressionBuilder<DB, 'pages'>) {
    return jsonArrayFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', sql`ANY(${eb.ref('pages.contributorIds')})`),
    ).as('contributors');
  }

  withHasChildren(eb: ExpressionBuilder<DB, 'pages'>) {
    return eb
      .exists(
        eb
          .selectFrom('pages as child')
          .select(sql`1`.as('one'))
          .whereRef('child.parentPageId', '=', 'pages.id')
          .where('child.deletedAt', 'is', null)
          .offset(0),
      )
      .$castTo<boolean>()
      .as('hasChildren');
  }

  async getPageIdsInSpaces(
    pageIds: string[],
    spaceIds: string[],
  ): Promise<string[]> {
    if (pageIds.length === 0 || spaceIds.length === 0) return [];
    const rows = await this.db
      .selectFrom('pages')
      .select('id')
      .where('id', 'in', pageIds)
      .where('spaceId', 'in', spaceIds)
      .execute();
    return rows.map((row) => row.id);
  }

  async getPageAndDescendants(
    parentPageId: string,
    opts: {
      includeContent: boolean;
      trx?: KyselyTransaction;
      copySource?: { userId: string; workspaceId: string; spaceId: string };
    },
  ) {
    return dbOrTx(this.db, opts.trx)
      .withRecursive('page_hierarchy', (db) =>
        db
          .selectFrom('pages')
          .select([
            'id',
            'slugId',
            'title',
            'icon',
            'coverPhoto',
            'coverPosition',
            'coverAttribution',
            'position',
            'parentPageId',
            'spaceId',
            'workspaceId',
            'createdAt',
            'updatedAt',
          ])
          .$if(opts?.includeContent, (qb) => qb.select('content'))
          .where('id', '=', parentPageId)
          .$if(!!opts.copySource, (qb) =>
            qb
              .where('workspaceId', '=', opts.copySource.workspaceId)
              .where('spaceId', '=', opts.copySource.spaceId)
              .where(
                'spaceId',
                'in',
                this.spaceMemberRepo.getUserSpaceIdsQuery(opts.copySource.userId),
              ),
          )
          .where('deletedAt', 'is', null)
          .unionAll((exp) =>
            exp
              .selectFrom('pages as p')
              .select([
                'p.id',
                'p.slugId',
                'p.title',
                'p.icon',
                'p.coverPhoto',
                'p.coverPosition',
                'p.coverAttribution',
                'p.position',
                'p.parentPageId',
                'p.spaceId',
                'p.workspaceId',
                'p.createdAt',
                'p.updatedAt',
              ])
              .$if(opts?.includeContent, (qb) => qb.select('p.content'))
              .innerJoin('page_hierarchy as ph', 'p.parentPageId', 'ph.id')
              .where('p.deletedAt', 'is', null)
              .whereRef('p.spaceId', '=', 'ph.spaceId'),
          ),
      )
      .selectFrom('page_hierarchy')
      .selectAll()
      .execute();
  }

  async copyPageProperties(
    pageIds: Map<string, string>,
    sourceSpaceId: string,
    actor: Pick<User, 'id' | 'workspaceId'>,
    trx: KyselyTransaction,
  ): Promise<void> {
    if (pageIds.size === 0) return;

    await sql`
      INSERT INTO page_properties (page_id, id, name, type, position, type_options, value, workspace_id)
      SELECT target.id, p.id, p.name, p.type, p.position, p.type_options, p.value, p.workspace_id
      FROM unnest(${[...pageIds.keys()]}::uuid[], ${[...pageIds.values()]}::uuid[]) AS m(source_id, target_id)
      JOIN pages ON pages.id = m.source_id
      JOIN pages target ON target.id = m.target_id AND target.workspace_id = pages.workspace_id
      JOIN page_properties p ON p.page_id = pages.id AND p.workspace_id = pages.workspace_id
      WHERE pages.workspace_id = ${actor.workspaceId} AND pages.space_id = ${sourceSpaceId}
        AND pages.space_id IN (${this.spaceMemberRepo.getUserSpaceIdsQuery(actor.id)})
        AND ${this.pagePermissionRepo.canUserAccessPageExpression(actor.id, actor.workspaceId)}
        AND pages.deleted_at IS NULL AND NOT pages.is_base AND NOT target.is_base
    `.execute(trx);
  }

  async isPageDescendant(
    ancestorPageId: string,
    descendantPageId: string,
    trx?: KyselyTransaction,
  ): Promise<boolean> {
    const result = await dbOrTx(this.db, trx)
      .withRecursive('page_ancestors', (db) =>
        db
          .selectFrom('pages')
          .select(['id', 'parentPageId'])
          .where('id', '=', descendantPageId)
          .union((exp) =>
            exp
              .selectFrom('pages as parent')
              .select(['parent.id', 'parent.parentPageId'])
              .innerJoin(
                'page_ancestors as ancestor',
                'ancestor.parentPageId',
                'parent.id',
              ),
          ),
      )
      .selectFrom('page_ancestors')
      .select('id')
      .where('id', '=', ancestorPageId)
      .executeTakeFirst();

    return Boolean(result);
  }

  /**
   * Get page and all descendants, excluding restricted pages and their subtrees.
   * More efficient than getPageAndDescendants + filtering because:
   * 1. Single DB query (no separate restricted IDs query)
   * 2. Stops traversing at restricted pages (doesn't fetch data to discard)
   * 3. No in-memory filtering needed
   */
  async getPageAndDescendantsExcludingRestricted(
    parentPageId: string,
    opts: { includeContent: boolean },
  ) {
    return (
      this.db
        .withRecursive('page_hierarchy', (db) =>
          db
            .selectFrom('pages')
            .leftJoin('pageAccess', 'pageAccess.pageId', 'pages.id')
            .select([
              'pages.id',
              'pages.slugId',
              'pages.title',
              'pages.icon',
              'pages.position',
              'pages.parentPageId',
              'pages.spaceId',
              'pages.workspaceId',
              'pages.updatedAt',
              sql<boolean>`page_access.id IS NOT NULL`.as('isRestricted'),
            ])
            .$if(opts?.includeContent, (qb) => qb.select('pages.content'))
            .where('pages.id', '=', parentPageId)
            .where('pages.deletedAt', 'is', null)
            .unionAll((exp) =>
              exp
                .selectFrom('pages as p')
                .innerJoin('page_hierarchy as ph', 'p.parentPageId', 'ph.id')
                .leftJoin('pageAccess', 'pageAccess.pageId', 'p.id')
                .select([
                  'p.id',
                  'p.slugId',
                  'p.title',
                  'p.icon',
                  'p.position',
                  'p.parentPageId',
                  'p.spaceId',
                  'p.workspaceId',
                  'p.updatedAt',
                  sql<boolean>`page_access.id IS NOT NULL`.as('isRestricted'),
                ])
                .$if(opts?.includeContent, (qb) => qb.select('p.content'))
                .where('p.deletedAt', 'is', null)
                .whereRef('p.spaceId', '=', 'ph.spaceId')
                // Only recurse into children of non-restricted pages
                .where('ph.isRestricted', '=', false),
            ),
        )
        .selectFrom('page_hierarchy')
        .select([
          'id',
          'slugId',
          'title',
          'icon',
          'position',
          'parentPageId',
          'spaceId',
          'workspaceId',
          'updatedAt',
        ])
        .$if(opts?.includeContent, (qb) => qb.select('content'))
        // Filter out restricted pages from the result
        .where('isRestricted', '=', false)
        .execute()
    );
  }

  /**
   * All pages of a space excluding restricted subtrees.
   * Used by public spaces; a restricted page hides its whole subtree.
   */
  async getSpacePagesExcludingRestricted(spaceId: string) {
    return this.db
      .withRecursive('page_hierarchy', (db) =>
        db
          .selectFrom('pages')
          .leftJoin('pageAccess', 'pageAccess.pageId', 'pages.id')
          .select([
            'pages.id',
            'pages.slugId',
            'pages.title',
            'pages.icon',
            'pages.position',
            'pages.parentPageId',
            'pages.spaceId',
            'pages.workspaceId',
            'pages.updatedAt',
            sql<boolean>`page_access.id IS NOT NULL`.as('isRestricted'),
          ])
          .where('pages.spaceId', '=', spaceId)
          .where('pages.parentPageId', 'is', null)
          .where('pages.deletedAt', 'is', null)
          .unionAll((exp) =>
            exp
              .selectFrom('pages as p')
              .innerJoin('page_hierarchy as ph', 'p.parentPageId', 'ph.id')
              .leftJoin('pageAccess', 'pageAccess.pageId', 'p.id')
              .select([
                'p.id',
                'p.slugId',
                'p.title',
                'p.icon',
                'p.position',
                'p.parentPageId',
                'p.spaceId',
                'p.workspaceId',
                'p.updatedAt',
                sql<boolean>`page_access.id IS NOT NULL`.as('isRestricted'),
              ])
              .where('p.deletedAt', 'is', null)
              .whereRef('p.spaceId', '=', 'ph.spaceId')
              .where('ph.isRestricted', '=', false),
          ),
      )
      .selectFrom('page_hierarchy')
      .select([
        'id',
        'slugId',
        'title',
        'icon',
        'position',
        'parentPageId',
        'spaceId',
        'workspaceId',
        'updatedAt',
      ])
      .where('isRestricted', '=', false)
      .execute();
  }

  async getFirstUnrestrictedRootPage(spaceId: string) {
    return this.db
      .selectFrom('pages')
      .select(['id', 'slugId'])
      .where('spaceId', '=', spaceId)
      .where('parentPageId', 'is', null)
      .where('deletedAt', 'is', null)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('pageAccess')
              .select('pageAccess.id')
              .whereRef('pageAccess.pageId', '=', 'pages.id'),
          ),
        ),
      )
      .orderBy('position', (ob) => ob.collate('C').asc())
      .executeTakeFirst();
  }
}
