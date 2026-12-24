import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { dbOrTx } from '@docmost/db/utils';
import {
  InsertableSpace,
  Space,
  UpdatableSpace,
} from '@docmost/db/types/entity.types';
import { ExpressionBuilder, sql, SqlBool } from 'kysely';
import { jsonObjectFrom } from 'kysely/helpers/postgres';
import { PaginationOptions } from '../../pagination/pagination-options';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';
import { DB } from '@docmost/db/types/db';
import { validate as isValidUUID } from 'uuid';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventName } from '../../../common/events/event.contants';

@Injectable()
export class SpaceRepo {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private eventEmitter: EventEmitter2,
  ) {}

  async findById(
    spaceId: string,
    workspaceId: string,
    opts?: {
      includeMemberCount?: boolean;
      includeArchivedBy?: boolean;
      includeDeleted?: boolean;
      withLock?: boolean;
      trx?: KyselyTransaction;
    },
  ): Promise<Space & { isPublished: SqlBool }> {
    const db = dbOrTx(this.db, opts?.trx);

    let query = db
      .selectFrom('spaces')
      .selectAll('spaces')
      .$if(opts?.includeMemberCount, (qb) => qb.select(this.withMemberCount))
      .$if(opts?.includeArchivedBy, (qb) => qb.select(this.withArchivedBy))
      .select((eb) => this.withIsPublished(eb))
      .$if(!opts?.includeDeleted, (qb) =>
        qb.where('spaces.deletedAt', 'is', null),
      )
      .where('workspaceId', '=', workspaceId);

    if (isValidUUID(spaceId)) {
      query = query.where('id', '=', spaceId);
    } else {
      query = query.where(sql`LOWER(slug)`, '=', sql`LOWER(${spaceId})`);
    }

    if (opts?.withLock && opts?.trx) {
      query = query.forUpdate();
    }

    return query.executeTakeFirst();
  }

  async findBySlug(
    slug: string,
    workspaceId: string,
    opts?: { includeMemberCount?: boolean; includeDeleted?: boolean },
  ): Promise<Space> {
    return await this.db
      .selectFrom('spaces')
      .selectAll('spaces')
      .$if(opts?.includeMemberCount, (qb) => qb.select(this.withMemberCount))
      .select((eb) => this.withIsPublished(eb))
      .$if(!opts?.includeDeleted, (qb) =>
        qb.where('spaces.deletedAt', 'is', null),
      )
      .where(sql`LOWER(slug)`, '=', sql`LOWER(${slug})`)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async findSettingsWithWorkspace(spaceId: string, workspaceId: string) {
    return this.db
      .selectFrom('spaces')
      .innerJoin('workspaces', 'workspaces.id', 'spaces.workspaceId')
      .select([
        'spaces.settings as spaceSettings',
        'workspaces.settings as workspaceSettings',
      ])
      .where('spaces.id', '=', spaceId)
      .where('spaces.workspaceId', '=', workspaceId)
      .where('spaces.deletedAt', 'is', null)
      .executeTakeFirst();
  }

  private readonly analyticsDisabled = sql<boolean>`settings @> '{"analytics":{"disabled":true}}'::jsonb`;

  async getAnalyticsEnabledSpaceIds(workspaceId: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('spaces')
      .select('id')
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null)
      .where(sql<boolean>`(${this.analyticsDisabled}) is not true`)
      .orderBy('id')
      .execute();
    return rows.map((row) => row.id);
  }

  async getAnalyticsDisabledSpaceIds(workspaceId: string): Promise<string[]> {
    // archived and trashed spaces can still have view history
    const rows = await this.db
      .selectFrom('spaces')
      .select('id')
      .where('workspaceId', '=', workspaceId)
      .where(this.analyticsDisabled)
      .orderBy('id')
      .execute();
    return rows.map(({ id }) => id);
  }

  async findPersonalSpace(
    userId: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<Space | undefined> {
    const db = dbOrTx(this.db, trx);
    return db
      .selectFrom('spaces')
      .selectAll('spaces')
      .where('workspaceId', '=', workspaceId)
      .where('creatorId', '=', userId)
      .where('isPersonal', '=', true)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  async findTrashedPersonalSpace(
    userId: string,
    workspaceId: string,
  ): Promise<Space | undefined> {
    return this.db
      .selectFrom('spaces')
      .selectAll('spaces')
      .where('workspaceId', '=', workspaceId)
      .where('creatorId', '=', userId)
      .where('isPersonal', '=', true)
      .where('deletedAt', 'is not', null)
      .executeTakeFirst();
  }

  async isArchived(spaceId: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('spaces')
      .select('archivedAt')
      .where('id', '=', spaceId)
      .executeTakeFirst();
    return Boolean(row?.archivedAt);
  }

  async slugExists(
    slug: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<boolean> {
    const db = dbOrTx(this.db, trx);
    let { count } = await db
      .selectFrom('spaces')
      .select((eb) => eb.fn.count('id').as('count'))
      .where(sql`LOWER(slug)`, '=', sql`LOWER(${slug})`)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
    count = count as number;
    return count != 0;
  }

  async updateSpace(
    updatableSpace: UpdatableSpace,
    spaceId: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ) {
    const db = dbOrTx(this.db, trx);
    return db
      .updateTable('spaces')
      .set({ ...updatableSpace, updatedAt: new Date() })
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .returningAll()
      .executeTakeFirst();
  }

  async updateSharingSettings(
    spaceId: string,
    workspaceId: string,
    prefKey: string,
    prefValue: string | boolean,
    trx?: KyselyTransaction,
  ) {
    const db = dbOrTx(this.db, trx);
    return db
      .updateTable('spaces')
      .set({
        settings: sql`COALESCE(settings, '{}'::jsonb)
          || jsonb_build_object('sharing', COALESCE(settings->'sharing', '{}'::jsonb)
          || jsonb_build_object('${sql.raw(prefKey)}', ${sql.lit(prefValue)}))`,
        updatedAt: new Date(),
      })
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .returningAll()
      .executeTakeFirst();
  }

  async updateExportSettings(
    spaceId: string,
    workspaceId: string,
    prefKey: string,
    prefValue: string | boolean,
    trx?: KyselyTransaction,
  ) {
    const db = dbOrTx(this.db, trx);
    return db
      .updateTable('spaces')
      .set({
        settings: sql`COALESCE(settings, '{}'::jsonb)
          || jsonb_build_object('export', COALESCE(settings->'export', '{}'::jsonb)
          || jsonb_build_object('${sql.raw(prefKey)}', ${sql.lit(prefValue)}))`,
        updatedAt: new Date(),
      })
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .returningAll()
      .executeTakeFirst();
  }

  async updateAnalyticsSettings(
    spaceId: string,
    workspaceId: string,
    disabled: boolean,
    trx: KyselyTransaction,
  ) {
    return trx
      .updateTable('spaces')
      .set({
        settings: sql`COALESCE(settings, '{}'::jsonb)
          || jsonb_build_object('analytics', COALESCE(settings->'analytics', '{}'::jsonb)
          || jsonb_build_object('disabled', ${disabled}::boolean))`,
      })
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async updateCommentSettings(
    spaceId: string,
    workspaceId: string,
    prefKey: string,
    prefValue: string | boolean,
    trx?: KyselyTransaction,
  ) {
    const db = dbOrTx(this.db, trx);
    return db
      .updateTable('spaces')
      .set({
        settings: sql`COALESCE(settings, '{}'::jsonb)
          || jsonb_build_object('comments', COALESCE(settings->'comments', '{}'::jsonb)
          || jsonb_build_object('${sql.raw(prefKey)}', ${sql.lit(prefValue)}))`,
        updatedAt: new Date(),
      })
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .returningAll()
      .executeTakeFirst();
  }

  async insertSpace(
    insertableSpace: InsertableSpace,
    trx?: KyselyTransaction,
  ): Promise<Space> {
    const db = dbOrTx(this.db, trx);
    return db
      .insertInto('spaces')
      .values(insertableSpace)
      .returningAll()
      .executeTakeFirst();
  }

  async getSpacesInWorkspace(
    workspaceId: string,
    pagination: PaginationOptions,
  ) {
    // todo: show spaces user have access based on visibility and memberships
    let query = this.db
      .selectFrom('spaces')
      .selectAll('spaces')
      .select((eb) => [this.withMemberCount(eb)])
      .select((eb) => this.withIsPublished(eb))
      .where('workspaceId', '=', workspaceId);

    if (pagination.query) {
      query = query.where((eb) =>
        eb(
          sql`f_unaccent(name)`,
          'ilike',
          sql`f_unaccent(${'%' + pagination.query + '%'})`,
        ).or(
          sql`f_unaccent(description)`,
          'ilike',
          sql`f_unaccent(${'%' + pagination.query + '%'})`,
        ),
      );
    }

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'name', direction: 'asc' },
        { expression: 'id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({ name: cursor.name, id: cursor.id }),
    });
  }

  async getTrashedSpaceIdsBefore(
    workspaceId: string,
    before: Date,
  ): Promise<string[]> {
    const rows = await this.db
      .selectFrom('spaces')
      .select('spaces.id')
      .where('workspaceId', '=', workspaceId)
      .where('spaces.deletedAt', '<', before)
      .execute();
    return rows.map((row) => row.id);
  }

  async getTrashedSpaces(workspaceId: string, pagination: PaginationOptions) {
    let query = this.db
      .selectFrom('spaces')
      .select([
        'spaces.id',
        'spaces.name',
        'spaces.slug',
        'spaces.description',
        'spaces.logo',
        'spaces.isPersonal',
        'spaces.archivedAt',
        'spaces.deletedAt',
        'spaces.workspaceId',
      ])
      .select((eb) => this.withDeletedBy(eb))
      .where('workspaceId', '=', workspaceId)
      .where('spaces.deletedAt', 'is not', null);

    if (pagination.query) {
      query = query.where((eb) =>
        eb(
          sql`f_unaccent(name)`,
          'ilike',
          sql`f_unaccent(${'%' + pagination.query + '%'})`,
        ).or(
          sql`f_unaccent(description)`,
          'ilike',
          sql`f_unaccent(${'%' + pagination.query + '%'})`,
        ),
      );
    }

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

  withMemberCount(eb: ExpressionBuilder<DB, 'spaces'>) {
    const subquery = eb
      .selectFrom('spaceMembers')
      .select('spaceMembers.userId')
      .where('spaceMembers.userId', 'is not', null)
      .whereRef('spaceMembers.spaceId', '=', 'spaces.id')
      .union(
        eb
          .selectFrom('spaceMembers')
          .where('spaceMembers.groupId', 'is not', null)
          .leftJoin('groups', 'groups.id', 'spaceMembers.groupId')
          .leftJoin('groupUsers', 'groupUsers.groupId', 'groups.id')
          .select('groupUsers.userId')
          .whereRef('spaceMembers.spaceId', '=', 'spaces.id'),
      )
      .as('userId');

    return eb
      .selectFrom(subquery)
      .select((eb) => eb.fn.count('userId').as('count'))
      .as('memberCount');
  }

  withIsPublished(eb: ExpressionBuilder<DB, 'spaces'>) {
    return eb
      .exists(
        eb
          .selectFrom('publicSpaces')
          .select('publicSpaces.id')
          .whereRef('publicSpaces.spaceId', '=', 'spaces.id')
          .where('publicSpaces.enabled', '=', true),
      )
      .as('isPublished');
  }

  withArchivedBy(eb: ExpressionBuilder<DB, 'spaces'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'spaces.archivedById'),
    ).as('archivedBy');
  }

  withDeletedBy(eb: ExpressionBuilder<DB, 'spaces'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'spaces.deletedById'),
    ).as('deletedBy');
  }

  async deleteSpace(spaceId: string, workspaceId: string): Promise<number> {
    const result = await this.db
      .deleteFrom('spaces')
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();

    const deleted = Number(result.numDeletedRows);
    if (deleted > 0) {
      this.eventEmitter.emit(EventName.SPACE_DELETED, {
        spaceId,
        workspaceId,
      });
    }
    return deleted;
  }
}
