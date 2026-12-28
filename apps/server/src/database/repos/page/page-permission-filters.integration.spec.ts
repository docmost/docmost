import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../types/db.interface';
import { PageRepo } from './page.repo';
import { PagePermissionRepo } from './page-permission.repo';

const databaseUrl = process.env.PAGE_PERMISSION_TEST_DATABASE_URL;

class Rollback extends Error {}

type Seeded = {
  db: Kysely<DbInterface>;
  permissions: PagePermissionRepo;
  spaceId: string;
  member: string;
  pageIds: string[];
  name: (id: string) => string;
};

type Role = 'reader' | 'writer';

// `member` belongs to `team`, not to `otherTeam`. The author can edit every restricted page.
const PAGES: {
  name: string;
  parent?: string;
  trashed?: boolean;
  access?: { member?: Role; team?: Role; otherTeam?: Role };
  memberCan: 'edit' | 'view' | 'nothing';
}[] = [
  { name: 'open', memberCan: 'edit' },
  { name: 'open child', parent: 'open', memberCan: 'edit' },
  { name: 'closed', access: {}, memberCan: 'nothing' },
  { name: 'closed child', parent: 'closed', memberCan: 'nothing' },
  {
    name: 'closed grandchild',
    parent: 'closed child',
    memberCan: 'nothing',
  },
  {
    name: 'write below closed',
    parent: 'closed',
    access: { member: 'writer' },
    memberCan: 'nothing',
  },
  { name: 'read', access: { member: 'reader' }, memberCan: 'view' },
  { name: 'read child', parent: 'read', memberCan: 'view' },
  { name: 'read grandchild', parent: 'read child', memberCan: 'view' },
  {
    name: 'write below read',
    parent: 'read',
    access: { member: 'writer' },
    memberCan: 'edit',
  },
  {
    name: 'write below read child',
    parent: 'write below read',
    memberCan: 'edit',
  },
  { name: 'write', access: { member: 'writer' }, memberCan: 'edit' },
  {
    name: 'team read below write',
    parent: 'write',
    access: { team: 'reader' },
    memberCan: 'view',
  },
  {
    name: 'read, team write',
    access: { member: 'reader', team: 'writer' },
    memberCan: 'edit',
  },
  {
    name: 'other team write',
    access: { otherTeam: 'writer' },
    memberCan: 'nothing',
  },
  { name: 'closed children only', memberCan: 'edit' },
  {
    name: 'closed below open',
    parent: 'closed children only',
    access: {},
    memberCan: 'nothing',
  },
  { name: 'trashed children only', memberCan: 'edit' },
  {
    name: 'trashed',
    parent: 'trashed children only',
    trashed: true,
    memberCan: 'edit',
  },
  { name: 'trashed closed', trashed: true, access: {}, memberCan: 'nothing' },
  {
    name: 'below trashed closed',
    parent: 'trashed closed',
    memberCan: 'nothing',
  },
];

const VISIBLE = PAGES.filter((page) => page.memberCan !== 'nothing');

(databaseUrl ? describe : describe.skip)(
  'page permission filters in PostgreSQL',
  () => {
    const run = async (
      body: (seeded: Seeded) => Promise<void>,
      otherPages = 0,
    ) => {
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
            await body(await seed(trx as any, otherPages));
            throw new Rollback();
          })
          .catch((err) => {
            if (!(err instanceof Rollback)) throw err;
          });
      } finally {
        await db.destroy();
      }
    };

    const seed = async (
      db: Kysely<DbInterface>,
      otherPages: number,
    ): Promise<Seeded> => {
      const tag = Math.random().toString(36).slice(2, 8);
      const { id: workspaceId } = await db
        .insertInto('workspaces')
        .values({ name: `page-permission-filters-${tag}` })
        .returning('id')
        .executeTakeFirstOrThrow();
      const { id: spaceId } = await db
        .insertInto('spaces')
        .values({ name: 'space', slug: `space-${tag}`, workspaceId })
        .returning('id')
        .executeTakeFirstOrThrow();
      const user = async (name: string) =>
        (
          await db
            .insertInto('users')
            .values({
              name,
              email: `${name}-${tag}@page-permission.test`,
              workspaceId,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      const author = await user('author');
      const member = await user('member');
      const group = async (name: string, userId: string) => {
        const { id: groupId } = await db
          .insertInto('groups')
          .values({ name: `${name}-${tag}`, workspaceId, isDefault: false })
          .returning('id')
          .executeTakeFirstOrThrow();
        await db.insertInto('groupUsers').values({ userId, groupId }).execute();
        return groupId;
      };
      const team = await group('team', member);
      const otherTeam = await group('other-team', author);

      // Restricted pages the member can't open, stored ahead of PAGES so that a scan meets them first.
      await sql`
        with other_pages as (
          insert into pages (slug_id, space_id, workspace_id)
          select 'other' || n, ${spaceId}, ${workspaceId}
          from generate_series(1, ${otherPages}::int) n
          returning id, space_id, workspace_id
        ), restricted as (
          insert into page_access (page_id, space_id, workspace_id, access_level)
          select id, space_id, workspace_id, 'restricted' from other_pages
          returning id
        )
        insert into page_permissions (page_access_id, user_id, role)
        select id, ${author}, 'writer' from restricted
      `.execute(db);

      const ids = new Map<string, string>();
      for (const [index, page] of PAGES.entries()) {
        const { id: pageId } = await db
          .insertInto('pages')
          .values({
            slugId: `${tag}${index}`,
            title: page.name,
            parentPageId: page.parent ? ids.get(page.parent) : null,
            spaceId,
            workspaceId,
            deletedAt: page.trashed ? new Date() : null,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        ids.set(page.name, pageId);
        if (!page.access) continue;

        const { id: pageAccessId } = await db
          .insertInto('pageAccess')
          .values({ pageId, workspaceId, spaceId, accessLevel: 'restricted' })
          .returning('id')
          .executeTakeFirstOrThrow();
        const grants = [
          { userId: author, role: 'writer' },
          { userId: member, role: page.access.member },
          { groupId: team, role: page.access.team },
          { groupId: otherTeam, role: page.access.otherTeam },
        ];
        for (const grant of grants.filter(({ role }) => role)) {
          await db
            .insertInto('pagePermissions')
            .values({ pageAccessId, ...grant })
            .execute();
        }
      }

      const names = new Map([...ids].map(([name, id]) => [id, name]));
      return {
        db,
        permissions: new PagePermissionRepo(db as any, null, null),
        spaceId,
        member,
        pageIds: [...ids.values()],
        name: (id) => names.get(id),
      };
    };

    const rowsRead = async (db: Kysely<DbInterface>) => {
      const { rows } = await sql<{ count: string }>`
        select sum(seq_tup_read + idx_tup_fetch) as count
        from pg_stat_xact_user_tables
        where relname in ('page_access', 'page_permissions')
      `.execute(db);
      return Number(rows[0].count);
    };

    it('keeps the pages the member can open', async () => {
      await run(async ({ permissions, member, spaceId, pageIds, name }) => {
        const visible = VISIBLE.map((page) => page.name).sort();
        for (const space of [undefined, spaceId]) {
          const ids = await permissions.filterAccessiblePageIds({
            pageIds,
            userId: member,
            spaceId: space,
          });
          expect(ids.map(name).sort()).toEqual(visible);
        }
      });
    });

    it('lets the nearest restricted page decide who can edit', async () => {
      await run(async ({ permissions, member, pageIds, name }) => {
        const pages = await permissions.filterAccessiblePageIdsWithPermissions(
          pageIds,
          member,
        );
        expect(
          Object.fromEntries(
            pages.map(({ id, canEdit }) => [
              name(id),
              canEdit ? 'edit' : 'view',
            ]),
          ),
        ).toEqual(
          Object.fromEntries(
            VISIBLE.map((page) => [page.name, page.memberCan]),
          ),
        );
      });
    });

    it('finds the parents with a live child the member can open', async () => {
      await run(async ({ permissions, member, pageIds, name }) => {
        const parents = await permissions.getParentIdsWithAccessibleChildren(
          pageIds,
          member,
        );
        expect(parents.map(name).sort()).toEqual([
          'open',
          'read',
          'read child',
          'write',
          'write below read',
        ]);
      });
    });

    it('finds the pages with a live child that has no restriction of its own', async () => {
      await run(async ({ db, permissions, pageIds, name }) => {
        const repo = new PageRepo(db as any, null, null, permissions);
        const pages = await Promise.all(
          pageIds.map((id) =>
            repo.findById(id, { includeHasUnrestrictedChildren: true }),
          ),
        );
        const parents = pages.filter((page: any) => page.hasChildren);
        expect(parents.map(({ id }) => name(id)).sort()).toEqual([
          'closed',
          'closed child',
          'open',
          'read',
          'read child',
          'trashed closed',
          'write below read',
        ]);
      });
    });

    it('drops unknown pages and returns a repeated page once', async () => {
      await run(async ({ permissions, member, pageIds: [open] }) => {
        const pageIds = [open, randomUUID(), open];
        expect(
          await permissions.filterAccessiblePageIds({
            pageIds,
            userId: member,
          }),
        ).toEqual([open]);
        expect(
          await permissions.filterAccessiblePageIdsWithPermissions(
            pageIds,
            member,
          ),
        ).toEqual([{ id: open, canEdit: true }]);
      });
    });

    it.each<[string, (seeded: Seeded) => Promise<unknown>]>([
      [
        'filterAccessiblePageIds',
        ({ permissions, member, pageIds }) =>
          permissions.filterAccessiblePageIds({ pageIds, userId: member }),
      ],
      [
        'filterAccessiblePageIdsWithPermissions',
        ({ permissions, member, pageIds }) =>
          permissions.filterAccessiblePageIdsWithPermissions(pageIds, member),
      ],
      [
        'getParentIdsWithAccessibleChildren',
        ({ permissions, member, pageIds }) =>
          permissions.getParentIdsWithAccessibleChildren(pageIds, member),
      ],
    ])('%s does not read the restrictions of other pages', async (_, call) => {
      // Enough for a lookup to be cheaper than reading them all.
      const otherPages = 2000;
      await run(async (seeded) => {
        const { db } = seeded;
        await sql`analyze pages, page_access, page_permissions`.execute(db);

        const before = await rowsRead(db);
        await call(seeded);
        expect((await rowsRead(db)) - before).toBeLessThan(otherPages);
      }, otherPages);
    });

    it('looks for an unrestricted child without reading the restrictions of other pages', async () => {
      const otherPages = 2000;
      await run(async ({ db, permissions, spaceId, pageIds }) => {
        const [open, , closed] = pageIds;
        // One big folder makes Postgres expect many children in every folder.
        await sql`
          update pages set parent_page_id = ${open}
          where space_id = ${spaceId} and slug_id like 'other%'
        `.execute(db);
        await sql`analyze pages, page_access`.execute(db);

        const repo = new PageRepo(db as any, null, null, permissions);
        const before = await rowsRead(db);
        await repo.findById(closed, { includeHasUnrestrictedChildren: true });
        expect((await rowsRead(db)) - before).toBeLessThan(otherPages);
      }, otherPages);
    });
  },
);
