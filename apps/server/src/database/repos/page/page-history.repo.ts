import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '../../types/kysely.types';
import { dbOrTx } from '../../utils';
import { Page, PageHistory } from '@docmost/db/types/entity.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';
import { jsonArrayFrom, jsonObjectFrom } from 'kysely/helpers/postgres';
import { ExpressionBuilder, InsertObject, sql } from 'kysely';
import { DB } from '@docmost/db/types/db';
import type { DbInterface } from '../../types/db.interface';
import type { PageAttribution } from '../../../collaboration/page-edit-source';

@Injectable()
export class PageHistoryRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  private baseFields: Array<keyof PageHistory> = [
    'id',
    'pageId',
    'slugId',
    'title',
    'icon',
    'coverPhoto',
    'lastUpdatedById',
    'contributorIds',
    'attributions',
    'spaceId',
    'workspaceId',
    'createdAt',
    'version',
  ];

  async findById(
    pageHistoryId: string,
    opts?: {
      includeContent?: boolean;
      trx?: KyselyTransaction;
    },
  ): Promise<PageHistory> {
    const db = dbOrTx(this.db, opts?.trx);

    return await db
      .selectFrom('pageHistory')
      .select(this.baseFields)
      .$if(opts?.includeContent, (qb) => qb.select('content'))
      .select((eb) => this.withLastUpdatedBy(eb))
      .select((eb) => this.withContributors(eb))
      .where('id', '=', pageHistoryId)
      .executeTakeFirst();
  }

  async insertPageHistory(
    insertablePageHistory: InsertObject<DbInterface, 'pageHistory'>,
    trx?: KyselyTransaction,
  ): Promise<Pick<PageHistory, 'id'>> {
    return dbOrTx(this.db, trx)
      .insertInto('pageHistory')
      .values(insertablePageHistory)
      .returning('id')
      .executeTakeFirst();
  }

  async saveHistory(
    page: Page,
    opts?: {
      contributorIds?: string[];
      attributions?: PageAttribution[];
      copyCurrentContent?: boolean;
      trx?: KyselyTransaction;
    },
  ): Promise<Pick<PageHistory, 'id'>> {
    // The recorder holds the page lock. Verification may instead supply a
    // previous document, which must be stored exactly as supplied.
    const content =
      opts?.trx && opts.copyCurrentContent
        ? opts.trx.selectFrom('pages').select('content').where('id', '=', page.id)
        : page.content;

    return this.insertPageHistory(
      {
        pageId: page.id,
        slugId: page.slugId,
        title: page.title,
        content,
        icon: page.icon,
        coverPhoto: page.coverPhoto,
        lastUpdatedById: page.lastUpdatedById ?? page.creatorId,
        contributorIds: opts?.contributorIds,
        attributions: opts?.attributions,
        spaceId: page.spaceId,
        workspaceId: page.workspaceId,
        // Transactions can start in a different order than they lock the page.
        createdAt: sql<Date>`statement_timestamp()`,
        updatedAt: sql<Date>`statement_timestamp()`,
      },
      opts?.trx,
    );
  }

  async updateAttributions(
    historyId: string,
    contributorIds: string[],
    attributions: PageAttribution[],
    trx: KyselyTransaction,
  ) {
    await trx
      .updateTable('pageHistory')
      .set({ contributorIds, attributions })
      .where('id', '=', historyId)
      .execute();
  }

  async findPageHistoryByPageId(pageId: string, pagination: PaginationOptions) {
    const query = this.db
      .selectFrom('pageHistory')
      .select(this.baseFields)
      .select((eb) => this.withLastUpdatedBy(eb))
      .select((eb) => this.withContributors(eb))
      .where('pageId', '=', pageId);

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [{ expression: 'id', direction: 'desc' }],
      parseCursor: (cursor) => ({ id: cursor.id }),
    });
  }

  private latestVersion(pageId: string, trx?: KyselyTransaction) {
    return dbOrTx(this.db, trx)
      .selectFrom('pageHistory')
      .where('pageId', '=', pageId)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(1);
  }

  async findHistoryComparison(pageId: string, trx?: KyselyTransaction) {
    const latest = this.latestVersion(pageId, trx)
      .select(['id', 'title', 'content'])
      .as('latest');

    // Read both bodies in a single snapshot, including pages with no versions.
    return dbOrTx(this.db, trx)
      .selectFrom('pages')
      .leftJoin(latest, (join) => join.onTrue())
      .select([
        'pages.title',
        'pages.content',
        sql<string>`pages.xmin::text`.as('revision'),
        'latest.id as lastId',
        'latest.title as lastTitle',
        'latest.content as lastContent',
      ])
      .where('pages.id', '=', pageId)
      .executeTakeFirst();
  }

  async findPageLastHistory(
    pageId: string,
    opts?: {
      includeContent?: boolean;
      trx?: KyselyTransaction;
    },
  ) {
    return this.latestVersion(pageId, opts?.trx)
      .select(this.baseFields)
      .$if(opts?.includeContent, (qb) => qb.select('content'))
      .executeTakeFirst();
  }

  withLastUpdatedBy(eb: ExpressionBuilder<DB, 'pageHistory'>) {
    return eb
      .case()
      .when(
        eb.and([
          eb('pageHistory.version', 'is not', null),
          eb('pageHistory.lastUpdatedById', 'is', null),
        ]),
      )
      .then(
        sql`json_build_object('id', null, 'name', ${'Unknown User'}::text, 'avatar_url', null)`,
      )
      .else(
        jsonObjectFrom(
          eb
            .selectFrom('users')
            .select(['users.id', 'users.name', 'users.avatarUrl'])
            .whereRef('users.id', '=', 'pageHistory.lastUpdatedById'),
        ),
      )
      .end()
      .as('lastUpdatedBy');
  }

  withContributors(eb: ExpressionBuilder<DB, 'pageHistory'>) {
    return jsonArrayFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef(
          'users.id',
          '=',
          sql`ANY(${eb.ref('pageHistory.contributorIds')})`,
        ),
    ).as('contributors');
  }
}
