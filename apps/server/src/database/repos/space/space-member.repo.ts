import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { InjectKysely } from 'nestjs-kysely';
import {
  KyselyDB,
  KyselyTransaction,
  PermissionQueryOptions,
} from '@docmost/db/types/kysely.types';
import { dbOrTx } from '@docmost/db/utils';
import { ExpressionBuilder, sql } from 'kysely';
import { DB } from '@docmost/db/types/db';
import {
  InsertableSpaceMember,
  SpaceMember,
  UpdatableSpaceMember,
} from '@docmost/db/types/entity.types';
import { PaginationOptions } from '../../pagination/pagination-options';
import {
  GroupSpaceRow,
  MemberInfo,
  UserSpaceAccessRow,
  UserSpaceIdsOptions,
  UserSpaceRole,
} from './types';
import {
  CursorPaginationResult,
  executeWithCursorPagination,
} from '@docmost/db/pagination/cursor-pagination';
import { GroupRepo } from '@docmost/db/repos/group/group.repo';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { withCache } from '../../../common/helpers/with-cache';
import {
  CacheKey,
  PERMISSION_CACHE_TTL_MS,
  SPACE_MEMBER_COUNT_TTL_MS,
} from '../../../common/helpers/cache-keys';
import { SpaceListStatus } from '../../../core/space/space.constants';

@Injectable()
export class SpaceMemberRepo {
  private readonly logger = new Logger(SpaceMemberRepo.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly groupRepo: GroupRepo,
    private readonly spaceRepo: SpaceRepo,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async insertSpaceMember(
    insertableSpaceMember: InsertableSpaceMember,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .insertInto('spaceMembers')
      .values(insertableSpaceMember)
      .returningAll()
      .execute();
  }

  async updateSpaceMember(
    updatableSpaceMember: UpdatableSpaceMember,
    spaceMemberId: string,
    spaceId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .updateTable('spaceMembers')
      .set(updatableSpaceMember)
      .where('id', '=', spaceMemberId)
      .where('spaceId', '=', spaceId)
      .execute();
  }

  async getSpaceMemberByTypeId(
    spaceId: string,
    opts: {
      userId?: string;
      groupId?: string;
    },
    trx?: KyselyTransaction,
  ): Promise<SpaceMember> {
    const db = dbOrTx(this.db, trx);
    let query = db
      .selectFrom('spaceMembers')
      .selectAll()
      .where('spaceId', '=', spaceId);
    if (opts.userId) {
      query = query.where('userId', '=', opts.userId);
    } else if (opts.groupId) {
      query = query.where('groupId', '=', opts.groupId);
    } else {
      throw new BadRequestException('Please provide a userId or groupId');
    }
    return query.executeTakeFirst();
  }

  async removeSpaceMemberById(
    memberId: string,
    spaceId: string,
    opts?: { trx?: KyselyTransaction },
  ): Promise<void> {
    const { trx } = opts;
    const db = dbOrTx(this.db, trx);
    await db
      .deleteFrom('spaceMembers')
      .where('id', '=', memberId)
      .where('spaceId', '=', spaceId)
      .execute();
  }

  async roleCountBySpaceId(
    role: string,
    spaceId: string,
    trx?: KyselyTransaction,
  ): Promise<number> {
    const db = dbOrTx(this.db, trx);
    const { count } = await db
      .selectFrom('spaceMembers')
      .select((eb) => eb.fn.count('role').as('count'))
      .where('role', '=', role)
      .where('spaceId', '=', spaceId)
      .executeTakeFirst();

    return count as number;
  }

  async getSpaceMembersPaginated(
    spaceId: string,
    pagination: PaginationOptions,
    opts?: { adminView?: boolean },
  ) {
    let baseQuery = this.db
      .selectFrom('spaceMembers')
      .leftJoin('users', 'users.id', 'spaceMembers.userId')
      .leftJoin('groups', 'groups.id', 'spaceMembers.groupId')
      .select([
        'spaceMembers.id as id',
        'users.id as userId',
        'users.name as userName',
        'users.avatarUrl as userAvatarUrl',
        'users.email as userEmail',
        'groups.id as groupId',
        'groups.name as groupName',
        'groups.isDefault as groupIsDefault',
        'spaceMembers.role',
        'spaceMembers.createdAt',
      ])
      .select((eb) => this.groupRepo.withMemberCount(eb, opts))
      .select(
        sql<number>`case when groups.id is not null then 1 else 0 end`.as(
          'isGroup',
        ),
      )
      .select(
        sql<number>`case "space_members"."role" when 'admin' then 1 when 'writer' then 2 when 'reader' then 3 else 4 end`.as(
          'roleOrder',
        ),
      )
      .select(sql<string>`coalesce(users.name, groups.name)`.as('memberName'))
      .where('spaceId', '=', spaceId);

    if (pagination.query) {
      baseQuery = baseQuery.where((eb) =>
        eb(
          sql`f_unaccent(users.name)`,
          'ilike',
          sql`f_unaccent(${'%' + pagination.query + '%'})`,
        )
          .or(
            sql`users.email`,
            'ilike',
            sql`f_unaccent(${'%' + pagination.query + '%'})`,
          )
          .or(
            sql`f_unaccent(groups.name)`,
            'ilike',
            sql`f_unaccent(${'%' + pagination.query + '%'})`,
          ),
      );
    }

    const query = this.db.selectFrom(baseQuery.as('sub')).selectAll('sub');

    const result = await executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'sub.roleOrder', direction: 'asc', key: 'roleOrder' },
        { expression: 'sub.isGroup', direction: 'desc', key: 'isGroup' },
        { expression: 'sub.memberName', direction: 'asc', key: 'memberName' },
        { expression: 'sub.id', direction: 'asc', key: 'id' },
      ],
      parseCursor: (cursor) => ({
        roleOrder: parseInt(cursor.roleOrder, 10),
        isGroup: parseInt(cursor.isGroup, 10),
        memberName: cursor.memberName,
        id: cursor.id,
      }),
    });

    let memberInfo: MemberInfo;

    const members = result.items.map((member) => {
      if (member.userId) {
        memberInfo = {
          id: member.userId,
          name: member.userName,
          email: member.userEmail,
          avatarUrl: member.userAvatarUrl,
          type: 'user',
        };
      } else if (member.groupId) {
        memberInfo = {
          id: member.groupId,
          name: member.groupName,
          memberCount: member.memberCount as number,
          isDefault: member.groupIsDefault,
          type: 'group',
        };
      }

      return {
        ...memberInfo,
        role: member.role,
        createdAt: member.createdAt,
      };
    });

    result.items = members as any;

    return result;
  }

  /*
   * we want to get a user's role in a space.
   * they user can be a member either directly or via a group
   * we will pass the user id and space id to return the user's roles
   * if the user is a member of the space via multiple groups
   * if the user has no space permission it should return an empty array,
   * maybe we should throw an exception?
   */
  async getUserSpaceRoles(
    userId: string,
    spaceId: string,
    opts?: PermissionQueryOptions,
  ): Promise<UserSpaceRole[]> {
    const db = dbOrTx(this.db, opts?.trx);
    return withCache(
      this.cacheManager,
      CacheKey.SPACE_ROLES(userId, spaceId),
      PERMISSION_CACHE_TTL_MS,
      async () => {
        const roles = await db
          .selectFrom('spaceMembers')
          .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
          .select(['spaceMembers.userId', 'spaceMembers.role'])
          .where('spaceMembers.userId', '=', userId)
          .where('spaceMembers.spaceId', '=', spaceId)
          .where('spaces.deletedAt', 'is', null)
          .unionAll(
            db
              .selectFrom('spaceMembers')
              .innerJoin(
                'groupUsers',
                'groupUsers.groupId',
                'spaceMembers.groupId',
              )
              .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
              .select(['groupUsers.userId', 'spaceMembers.role'])
              .where('groupUsers.userId', '=', userId)
              .where('spaceMembers.spaceId', '=', spaceId)
              .where('spaces.deletedAt', 'is', null),
          )
          .execute();

        if (!roles || roles.length === 0) {
          return undefined;
        }
        return roles;
      },
      opts?.trx ? { skipCache: true } : opts,
    );
  }

  async getUserIdsWithSpaceAccess(
    userIds: string[],
    spaceId: string,
  ): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();

    // Everyone can exceed the parameter limit when expanded in both branches.
    const candidates = sql<string>`ANY(${userIds}::uuid[])`;
    const rows = await this.db
      .selectFrom('spaceMembers')
      .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
      .select('spaceMembers.userId')
      .where('spaceMembers.userId', '=', candidates)
      .where('spaceMembers.spaceId', '=', spaceId)
      .where('spaces.deletedAt', 'is', null)
      .unionAll(
        this.db
          .selectFrom('spaceMembers')
          .innerJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
          .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
          .select('groupUsers.userId')
          .where('groupUsers.userId', '=', candidates)
          .where('spaceMembers.spaceId', '=', spaceId)
          .where('spaces.deletedAt', 'is', null),
      )
      .execute();

    return new Set(rows.map((r) => r.userId));
  }

  async getSpaceIdsByGroupIds(
    groupIds: string[],
    opts?: { trx?: KyselyTransaction },
  ): Promise<string[]> {
    if (groupIds.length === 0) return [];
    const rows = await dbOrTx(this.db, opts?.trx)
      .selectFrom('spaceMembers')
      .select('spaceId')
      .distinct()
      .where('groupId', 'in', groupIds)
      .execute();

    return rows.map((r) => r.spaceId);
  }

  getUserSpaceIdsQuery(userId: string, opts?: UserSpaceIdsOptions) {
    const excludeArchived = !!opts?.excludeArchived;
    const keepArchivedSpaceId = opts?.keepArchivedSpaceId;

    const notArchived = (eb: ExpressionBuilder<DB, 'spaces'>) => {
      const active = eb('spaces.archivedAt', 'is', null);
      return keepArchivedSpaceId
        ? eb.or([active, eb('spaces.id', '=', keepArchivedSpaceId)])
        : active;
    };

    return this.db
      .selectFrom('spaceMembers')
      .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
      .select('spaces.id')
      .where('userId', '=', userId)
      .where('spaces.deletedAt', 'is', null)
      .$if(excludeArchived, (qb) => qb.where(notArchived))
      .union(
        this.db
          .selectFrom('spaceMembers')
          .innerJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
          .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
          .select('spaces.id')
          .where('groupUsers.userId', '=', userId)
          .where('spaces.deletedAt', 'is', null)
          .$if(excludeArchived, (qb) => qb.where(notArchived)),
      );
  }

  async getUserSpaceIds(
    userId: string,
    opts?: UserSpaceIdsOptions,
  ): Promise<string[]> {
    const membership = await this.getUserSpaceIdsQuery(userId, opts).execute();
    return membership.map((space) => space.id);
  }

  async getUserRolesForSpaces(
    userId: string,
    spaceIds: string[],
  ): Promise<{ spaceId: string; role: string }[]> {
    if (spaceIds.length === 0) return [];

    return this.db
      .selectFrom('spaceMembers')
      .select(['spaceId', 'role'])
      .where('userId', '=', userId)
      .where('spaceId', 'in', spaceIds)
      .unionAll(
        this.db
          .selectFrom('spaceMembers')
          .innerJoin(
            'groupUsers',
            'groupUsers.groupId',
            'spaceMembers.groupId',
          )
          .select(['spaceMembers.spaceId', 'spaceMembers.role'])
          .where('groupUsers.userId', '=', userId)
          .where('spaceMembers.spaceId', 'in', spaceIds),
      )
      .execute();
  }

  async loadMemberCounts(spaceIds: string[]) {
    return this.db
      .selectFrom('spaces')
      .select('spaces.id')
      .select((eb) => this.spaceRepo.withMemberCount(eb))
      .where('spaces.id', 'in', spaceIds)
      .execute();
  }

  // Only display counts are shared. The caller resolves the viewer's spaces first.
  async getMemberCounts(spaceIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!spaceIds.length) return counts;

    try {
      const cached = await this.cacheManager.mget<number>(
        spaceIds.map(CacheKey.SPACE_MEMBER_COUNT),
      );
      cached.forEach((count, index) => {
        if (typeof count === 'number') counts.set(spaceIds[index], count);
      });
    } catch (err) {
      this.logger.warn({ err }, 'Could not read space member counts');
    }

    const missing = spaceIds.filter((id) => !counts.has(id));
    if (!missing.length) return counts;

    const rows = await this.loadMemberCounts(missing);
    const entries = rows.map(({ id, memberCount }) => {
      const value = Number(memberCount);
      counts.set(id, value);
      return {
        key: CacheKey.SPACE_MEMBER_COUNT(id),
        value,
        ttl: SPACE_MEMBER_COUNT_TTL_MS,
      };
    });
    if (entries.length) {
      await this.cacheManager
        .mset(entries)
        .catch((err) =>
          this.logger.warn({ err }, 'Could not cache space member counts'),
        );
    }
    return counts;
  }

  async invalidateMemberCounts(spaceIds: string[]) {
    if (!spaceIds.length) return;
    await this.cacheManager
      .mdel(spaceIds.map(CacheKey.SPACE_MEMBER_COUNT))
      .catch((err) =>
        this.logger.warn({ err }, 'Could not clear space member counts'),
      );
  }

  async getUserSpaces(
    userId: string,
    pagination: PaginationOptions,
    opts?: { status?: SpaceListStatus; includeMemberCount?: boolean },
  ) {
    const status = opts?.status ?? 'active';

    let query = this.db
      .selectFrom('spaces')
      .selectAll()
      .where('id', 'in', this.getUserSpaceIdsQuery(userId))
      .$if(status !== 'all', (qb) =>
        qb.where('archivedAt', status === 'archived' ? 'is not' : 'is', null),
      );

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

    const result = await executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'name', direction: 'asc' },
        { expression: 'id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({ name: cursor.name, id: cursor.id }),
    });

    if (opts?.includeMemberCount === false) return result;
    const counts = await this.getMemberCounts(result.items.map((s) => s.id));
    return {
      ...result,
      items: result.items.map((space) => ({
        ...space,
        memberCount: counts.get(space.id) ?? 0,
      })),
    };
  }

  async getSharedSpacesPaginated(
    userId: string,
    viewerId: string,
    workspaceId: string,
    pagination: PaginationOptions,
  ) {
    const query = this.db
      .selectFrom('spaces')
      .select(['id', 'name', 'slug', 'logo'])
      .where('workspaceId', '=', workspaceId)
      .where(
        'id',
        'in',
        this.getUserSpaceIdsQuery(userId, { excludeArchived: true }),
      )
      .$if(viewerId !== userId, (qb) =>
        qb.where(
          'id',
          'in',
          this.getUserSpaceIdsQuery(viewerId, { excludeArchived: true }),
        ),
      );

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

  async getUserSpaceAccessPaginated(
    userId: string,
    workspaceId: string,
    pagination: PaginationOptions,
  ): Promise<CursorPaginationResult<UserSpaceAccessRow>> {
    let spacesQuery = this.db
      .selectFrom('spaces')
      .select(['id', 'name', 'slug', 'logo', 'archivedAt', 'isPersonal'])
      .where('workspaceId', '=', workspaceId)
      .where('id', 'in', this.getUserSpaceIdsQuery(userId));

    if (pagination.query) {
      spacesQuery = spacesQuery.where(
        sql`f_unaccent(name)`,
        'ilike',
        sql`f_unaccent(${'%' + pagination.query + '%'})`,
      );
    }

    const page = await executeWithCursorPagination(spacesQuery, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'name', direction: 'asc' },
        { expression: 'id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({ name: cursor.name, id: cursor.id }),
    });

    if (page.items.length === 0) {
      return { ...page, items: [] };
    }

    const accessRows = await this.db
      .selectFrom('spaceMembers')
      .leftJoin('groups', 'groups.id', 'spaceMembers.groupId')
      .select([
        'spaceMembers.spaceId',
        'spaceMembers.role',
        'groups.id as groupId',
        'groups.name as groupName',
      ])
      .where(
        'spaceMembers.spaceId',
        'in',
        page.items.map((space) => space.id),
      )
      .where((eb) =>
        eb.or([
          eb('spaceMembers.userId', '=', userId),
          eb(
            'spaceMembers.groupId',
            'in',
            eb
              .selectFrom('groupUsers')
              .select('groupUsers.groupId')
              .where('groupUsers.userId', '=', userId),
          ),
        ]),
      )
      .orderBy('groups.name')
      .execute();

    const accessBySpace = new Map<
      string,
      Pick<UserSpaceAccessRow, 'roles' | 'isDirect' | 'groups'>
    >();
    for (const row of accessRows) {
      const access = accessBySpace.get(row.spaceId) ?? {
        roles: [],
        isDirect: false,
        groups: [],
      };
      if (!access.roles.includes(row.role)) access.roles.push(row.role);
      if (row.groupId) {
        access.groups.push({ id: row.groupId, name: row.groupName });
      } else {
        access.isDirect = true;
      }
      accessBySpace.set(row.spaceId, access);
    }

    return {
      ...page,
      items: page.items.map((space) => ({
        ...space,
        ...(accessBySpace.get(space.id) ?? {
          roles: [],
          isDirect: false,
          groups: [],
        }),
      })),
    };
  }

  async countUserSpaces(
    userId: string,
    workspaceId: string,
  ): Promise<number | string> {
    const row = await this.db
      .selectFrom('spaces')
      .select((eb) => eb.fn.count('spaces.id').as('count'))
      .where('spaces.workspaceId', '=', workspaceId)
      .where('spaces.id', 'in', this.getUserSpaceIdsQuery(userId))
      .executeTakeFirst();

    return (row?.count ?? 0) as number | string;
  }

  async getGroupSpacesPaginated(
    groupId: string,
    workspaceId: string,
    pagination: PaginationOptions,
  ): Promise<CursorPaginationResult<GroupSpaceRow>> {
    let baseQuery = this.db
      .selectFrom('spaces')
      .innerJoin('spaceMembers', 'spaceMembers.spaceId', 'spaces.id')
      .select([
        'spaces.id',
        'spaces.name',
        'spaces.slug',
        'spaces.logo',
        'spaces.archivedAt',
        'spaceMembers.role',
      ])
      .where('spaceMembers.groupId', '=', groupId)
      .where('spaces.workspaceId', '=', workspaceId)
      .where('spaces.deletedAt', 'is', null);

    if (pagination.query) {
      baseQuery = baseQuery.where(
        sql`f_unaccent(spaces.name)`,
        'ilike',
        sql`f_unaccent(${'%' + pagination.query + '%'})`,
      );
    }

    const query = this.db.selectFrom(baseQuery.as('sub')).selectAll('sub');

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'sub.name', direction: 'asc', key: 'name' },
        { expression: 'sub.id', direction: 'asc', key: 'id' },
      ],
      parseCursor: (cursor) => ({ name: cursor.name, id: cursor.id }),
    }) as Promise<CursorPaginationResult<GroupSpaceRow>>;
  }

  async countGroupSpaces(
    groupId: string,
    workspaceId: string,
  ): Promise<number | string> {
    const row = await this.db
      .selectFrom('spaces')
      .innerJoin('spaceMembers', 'spaceMembers.spaceId', 'spaces.id')
      .select((eb) => eb.fn.count('spaces.id').as('count'))
      .where('spaceMembers.groupId', '=', groupId)
      .where('spaces.workspaceId', '=', workspaceId)
      .where('spaces.deletedAt', 'is', null)
      .executeTakeFirst();

    return (row?.count ?? 0) as number | string;
  }
}
