import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../types/db.interface';
import { PagePermissionRepo } from './page-permission.repo';

const databaseUrl = process.env.PAGE_PERMISSION_TEST_DATABASE_URL;

class Rollback extends Error {}

type Seeded = {
  db: Kysely<DbInterface>;
  workspaceId: string;
  usersWithAccess: (page: string, users: string[]) => Promise<string[]>;
};

const USERS = ['own', 'mixed', 'groups', 'plan only', 'budget only', 'none'];

const GROUPS: Record<string, string[]> = {
  team: ['mixed', 'groups'],
  finance: ['groups'],
};

const PAGES: {
  name: string;
  parent?: string;
  access?: { users: string[]; group: string };
}[] = [
  { name: 'open' },
  { name: 'plan', access: { users: ['own', 'plan only'], group: 'team' } },
  {
    name: 'budget',
    parent: 'plan',
    access: { users: ['own', 'mixed', 'budget only'], group: 'finance' },
  },
  { name: 'budget notes', parent: 'budget' },
];

(databaseUrl ? describe : describe.skip)('page permissions in PostgreSQL', () => {
  const run = async (body: (seeded: Seeded) => Promise<void>) => {
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({
        postgres: postgres(databaseUrl, { max: 1, onnotice: () => {} }),
      }),
      plugins: [new CamelCasePlugin()],
    });
    try {
      await db
        .transaction()
        .execute(async (trx) => {
          await body(await seed(trx as any));
          throw new Rollback();
        })
        .catch((err) => {
          if (!(err instanceof Rollback)) throw err;
        });
    } finally {
      await db.destroy();
    }
  };

  const seed = async (db: Kysely<DbInterface>): Promise<Seeded> => {
    const tag = Math.random().toString(36).slice(2, 8);
    const { id: workspaceId } = await db
      .insertInto('workspaces')
      .values({ name: `page-permission-${tag}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    const { id: spaceId } = await db
      .insertInto('spaces')
      .values({ name: 'space', slug: `space-${tag}`, workspaceId })
      .returning('id')
      .executeTakeFirstOrThrow();

    const userIds = new Map<string, string>();
    for (const [index, name] of USERS.entries()) {
      const { id } = await db
        .insertInto('users')
        .values({
          name,
          email: `${index}-${tag}@page-permission.test`,
          workspaceId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      userIds.set(name, id);
    }

    const groupIds = new Map<string, string>();
    for (const [name, members] of Object.entries(GROUPS)) {
      const { id: groupId } = await db
        .insertInto('groups')
        .values({ name: `${name}-${tag}`, workspaceId, isDefault: false })
        .returning('id')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('groupUsers')
        .values(members.map((user) => ({ groupId, userId: userIds.get(user) })))
        .execute();
      groupIds.set(name, groupId);
    }

    const pageIds = new Map<string, string>();
    for (const [index, { name, parent, access }] of PAGES.entries()) {
      const { id: pageId } = await db
        .insertInto('pages')
        .values({
          slugId: `${tag}${index}`,
          title: name,
          position: `a${index}`,
          parentPageId: parent ? pageIds.get(parent) : null,
          spaceId,
          workspaceId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      pageIds.set(name, pageId);
      if (!access) continue;

      const { id: pageAccessId } = await db
        .insertInto('pageAccess')
        .values({ pageId, workspaceId, spaceId, accessLevel: 'restricted' })
        .returning('id')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('pagePermissions')
        .values([
          ...access.users.map((user) => ({
            pageAccessId,
            userId: userIds.get(user),
            role: 'reader',
          })),
          { pageAccessId, groupId: groupIds.get(access.group), role: 'reader' },
        ])
        .execute();
    }

    const permissions = new PagePermissionRepo(db as any, null, null);
    return {
      db,
      workspaceId,
      usersWithAccess: async (page, users) => {
        const ids = await permissions.getUserIdsWithPageAccess(
          pageIds.get(page),
          users.map((user) => userIds.get(user)),
        );
        return ids.map((id) => USERS.find((user) => userIds.get(user) === id));
      },
    };
  };

  it('returns every user for a page without restricted ancestors', async () => {
    await run(async ({ usersWithAccess }) => {
      expect(await usersWithAccess('open', USERS)).toEqual(USERS);
    });
  });

  it('needs a permission, direct or through a group, on every restricted ancestor', async () => {
    await run(async ({ usersWithAccess }) => {
      expect(await usersWithAccess('plan', USERS)).toEqual([
        'own',
        'mixed',
        'groups',
        'plan only',
      ]);
      for (const page of ['budget', 'budget notes']) {
        expect(await usersWithAccess(page, USERS)).toEqual([
          'own',
          'mixed',
          'groups',
        ]);
      }
    });
  });

  it('returns only the users it was given', async () => {
    await run(async ({ usersWithAccess }) => {
      expect(await usersWithAccess('budget', ['none', 'groups'])).toEqual([
        'groups',
      ]);
      expect(await usersWithAccess('budget', ['none'])).toEqual([]);
      expect(await usersWithAccess('open', [])).toEqual([]);
    });
  });

  it('looks up the permissions of the page instead of reading all of them', async () => {
    await run(async ({ db, workspaceId, usersWithAccess }) => {
      // Enough restricted pages for a lookup to be cheaper than reading every permission.
      await sql`
        with other_pages as (
          insert into pages (slug_id, space_id, workspace_id)
          select slug || n, id, workspace_id
          from spaces, generate_series(1, 500) n
          where workspace_id = ${workspaceId}
          returning id, space_id, workspace_id
        ), restricted as (
          insert into page_access (page_id, space_id, workspace_id, access_level)
          select id, space_id, workspace_id, 'restricted' from other_pages
          returning id, workspace_id
        )
        insert into page_permissions (page_access_id, user_id, role)
        select restricted.id, users.id, 'reader'
        from restricted join users using (workspace_id)
      `.execute(db);
      await sql`analyze pages, page_access, page_permissions`.execute(db);

      const fullReads = async () => {
        const { rows } = await sql<{ count: string }>`
          select seq_scan as count from pg_stat_xact_user_tables
          where relname = 'page_permissions'
        `.execute(db);
        return Number(rows[0].count);
      };

      const before = await fullReads();
      await usersWithAccess('budget notes', USERS);
      expect((await fullReads()) - before).toBe(0);
    });
  });
});
