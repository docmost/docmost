import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../types/db.interface';
import { PaginationOptions } from '../../pagination/pagination-options';
import { GroupRepo } from '../group/group.repo';
import { SpaceMemberRepo } from './space-member.repo';

const databaseUrl = process.env.ACCESS_OVERVIEW_TEST_DATABASE_URL;

class Rollback extends Error {}

const page = (limit: number, cursor?: string) =>
  Object.assign(new PaginationOptions(), { limit, cursor });

(databaseUrl ? describe : describe.skip)(
  'access overview queries in PostgreSQL',
  () => {
    const run = async (
      body: (repos: {
        db: Kysely<DbInterface>;
        spaceMembers: SpaceMemberRepo;
        groups: GroupRepo;
        workspaceId: string;
      }) => Promise<void>,
    ) => {
      const db = new Kysely<DbInterface>({
        dialect: new PostgresJSDialect({
          postgres: postgres(databaseUrl, { max: 1 }),
        }),
        plugins: [new CamelCasePlugin()],
      });
      try {
        await db
          .transaction()
          .execute(async (trx) => {
            const workspace = await trx
              .insertInto('workspaces')
              .values({ name: 'access-overview-test' })
              .returning('id')
              .executeTakeFirstOrThrow();
            const groups = new GroupRepo(trx as any);
            const spaceMembers = new SpaceMemberRepo(
              trx as any,
              groups,
              null,
              null,
            );
            await body({
              db: trx as any,
              spaceMembers,
              groups,
              workspaceId: workspace.id,
            });
            throw new Rollback();
          })
          .catch((err) => {
            if (!(err instanceof Rollback)) throw err;
          });
      } finally {
        await db.destroy();
      }
    };

    const seedUser = (db: Kysely<DbInterface>, workspaceId: string, tag: string, deactivated = false) =>
      db
        .insertInto('users')
        .values({
          email: `${tag}@access-overview.test`,
          name: tag,
          workspaceId,
          deactivatedAt: deactivated ? new Date() : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

    const seedGroup = (db: Kysely<DbInterface>, workspaceId: string, name: string) =>
      db
        .insertInto('groups')
        .values({ name, workspaceId, isDefault: false })
        .returning('id')
        .executeTakeFirstOrThrow();

    const seedSpace = (
      db: Kysely<DbInterface>,
      workspaceId: string,
      name: string,
      extra: { archivedAt?: Date; deletedAt?: Date } = {},
    ) =>
      db
        .insertInto('spaces')
        .values({ name, slug: `${name}-${Math.random().toString(36).slice(2, 8)}`, workspaceId, ...extra })
        .returning('id')
        .executeTakeFirstOrThrow();

    it('merges direct and group access into one row per space with roles and ordered groups', async () => {
      await run(async ({ db, spaceMembers, workspaceId }) => {
        const user = await seedUser(db, workspaceId, 'member');
        const zeta = await seedGroup(db, workspaceId, 'Zeta');
        const alpha = await seedGroup(db, workspaceId, 'Alpha');
        await db
          .insertInto('groupUsers')
          .values([
            { userId: user.id, groupId: zeta.id },
            { userId: user.id, groupId: alpha.id },
          ])
          .execute();
        const space = await seedSpace(db, workspaceId, 'Docs');
        await db
          .insertInto('spaceMembers')
          .values([
            { spaceId: space.id, userId: user.id, role: 'reader' },
            { spaceId: space.id, groupId: zeta.id, role: 'writer' },
            { spaceId: space.id, groupId: alpha.id, role: 'admin' },
          ])
          .execute();

        const result = await spaceMembers.getUserSpaceAccessPaginated(
          user.id,
          workspaceId,
          page(20),
        );

        expect(result.items).toHaveLength(1);
        const row = result.items[0];
        expect([...row.roles].sort()).toEqual(['admin', 'reader', 'writer']);
        expect(row.isDirect).toBe(true);
        expect(row.groups.map((g) => g.name)).toEqual(['Alpha', 'Zeta']);
      });
    });

    it('excludes trashed spaces and includes archived ones', async () => {
      await run(async ({ db, spaceMembers, workspaceId }) => {
        const user = await seedUser(db, workspaceId, 'member');
        const archived = await seedSpace(db, workspaceId, 'Archived', { archivedAt: new Date() });
        const trashed = await seedSpace(db, workspaceId, 'Trashed', { deletedAt: new Date() });
        await db
          .insertInto('spaceMembers')
          .values([
            { spaceId: archived.id, userId: user.id, role: 'reader' },
            { spaceId: trashed.id, userId: user.id, role: 'reader' },
          ])
          .execute();

        const result = await spaceMembers.getUserSpaceAccessPaginated(
          user.id,
          workspaceId,
          page(20),
        );

        expect(result.items.map((s) => s.id)).toEqual([archived.id]);
      });
    });

    it('pages across spaces with the same name without duplicates or gaps', async () => {
      await run(async ({ db, spaceMembers, workspaceId }) => {
        const user = await seedUser(db, workspaceId, 'member');
        const ids: string[] = [];
        for (const name of ['Same', 'Same', 'Other']) {
          const space = await seedSpace(db, workspaceId, name);
          ids.push(space.id);
          await db
            .insertInto('spaceMembers')
            .values({ spaceId: space.id, userId: user.id, role: 'reader' })
            .execute();
        }

        const seen: string[] = [];
        let cursor: string | undefined;
        for (let i = 0; i < 5; i++) {
          const result = await spaceMembers.getUserSpaceAccessPaginated(
            user.id,
            workspaceId,
            page(1, cursor),
          );
          seen.push(...result.items.map((s) => s.id));
          if (!result.meta.hasNextPage) break;
          cursor = result.meta.nextCursor;
        }

        expect(seen).toHaveLength(3);
        expect(new Set(seen)).toEqual(new Set(ids));
      });
    });

    it('counts deactivated members in a user group list', async () => {
      await run(async ({ db, groups, workspaceId }) => {
        const active = await seedUser(db, workspaceId, 'active');
        const inactive = await seedUser(db, workspaceId, 'inactive', true);
        const group = await seedGroup(db, workspaceId, 'Team');
        await db
          .insertInto('groupUsers')
          .values([
            { userId: active.id, groupId: group.id },
            { userId: inactive.id, groupId: group.id },
          ])
          .execute();

        const result = await groups.getUserGroupsPaginated(
          active.id,
          workspaceId,
          page(20),
        );

        expect(Number(result.items[0].memberCount)).toBe(2);
      });
    });
  },
);
