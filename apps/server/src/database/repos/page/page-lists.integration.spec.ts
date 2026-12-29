import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import type { DbInterface } from '../../types/db.interface';
import { PaginationOptions } from '../../pagination/pagination-options';
import { CursorPaginationResult } from '../../pagination/cursor-pagination';
import { SpaceMemberRepo } from '../space/space-member.repo';
import { ShareRepo } from '../share/share.repo';
import { LabelRepo } from '../label/label.repo';
import { PageRepo } from './page.repo';
import { PagePermissionRepo } from './page-permission.repo';
import { SearchService } from '../../../core/search/search.service';
import { PageService } from '../../../core/page/services/page.service';

const databaseUrl = process.env.PAGE_LISTS_TEST_DATABASE_URL;

class Rollback extends Error {}

const pageOf = (limit: number, cursor?: string) =>
  Object.assign(new PaginationOptions(), { limit, cursor });

const cursorId = (cursor: string | null) =>
  cursor
    ? new URLSearchParams(Buffer.from(cursor, 'base64url').toString('utf8')).get(
        'id',
      )
    : null;

type Seeded = {
  db: Kysely<DbInterface>;
  pages: PageRepo;
  permissions: PagePermissionRepo;
  labels: LabelRepo;
  search: SearchService;
  sidebar: PageService;
  workspaceId: string;
  member: string;
  author: string;
  space: string;
  groupSpace: string;
  labelId: string;
  id: (name: string) => string;
  name: (id: string) => string;
};

// newest first; sidebar positions and search rank follow the same order
const PAGES: {
  name: string;
  space: 'space' | 'groupSpace' | 'otherSpace';
  parent?: string;
  deleted?: boolean;
  access?: 'none' | 'member' | 'group';
  label?: boolean;
}[] = [
  { name: 'closed', space: 'space', access: 'none' },
  { name: 'closed child', space: 'space', parent: 'closed', label: true },
  { name: 'closed grandchild', space: 'space', parent: 'closed child' },
  { name: 'group closed', space: 'groupSpace', access: 'none', label: true },
  { name: 'group closed child', space: 'groupSpace', parent: 'group closed' },
  { name: 'open', space: 'space', label: true },
  { name: 'shared', space: 'space', access: 'member', label: true },
  { name: 'shared closed child', space: 'space', parent: 'shared', access: 'none', label: true },
  { name: 'shared child', space: 'space', parent: 'shared' },
  { name: 'team shared', space: 'space', access: 'group' },
  { name: 'folder', space: 'space' },
  { name: 'folder closed child', space: 'space', parent: 'folder', access: 'none' },
  { name: 'folder child', space: 'space', parent: 'folder' },
  { name: 'group open', space: 'groupSpace', label: true },
  { name: 'elsewhere', space: 'otherSpace', label: true },
  { name: 'trashed closed', space: 'space', deleted: true, access: 'none' },
  { name: 'trashed under closed', space: 'space', parent: 'closed', deleted: true },
  { name: 'trashed open', space: 'space', deleted: true },
  { name: 'trashed under open', space: 'space', parent: 'open', deleted: true },
];

const VISIBLE = [
  'open',
  'shared',
  'shared child',
  'team shared',
  'folder',
  'folder child',
  'group open',
];

(databaseUrl ? describe : describe.skip)('page lists in PostgreSQL', () => {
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
      .values({ name: `page-lists-${tag}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    const user = async (name: string) =>
      (
        await db
          .insertInto('users')
          .values({ email: `${name}-${tag}@page-lists.test`, name, workspaceId })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    const member = await user('member');
    const author = await user('author');
    const { id: team } = await db
      .insertInto('groups')
      .values({ name: `team-${tag}`, workspaceId, isDefault: false })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db.insertInto('groupUsers').values({ userId: member, groupId: team }).execute();

    const spaceIds: Record<string, string> = {};
    for (const name of ['space', 'groupSpace', 'otherSpace']) {
      spaceIds[name] = (
        await db
          .insertInto('spaces')
          .values({ name, slug: `${name}-${tag}`.toLowerCase(), workspaceId })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    }
    await db
      .insertInto('spaceMembers')
      .values([
        { spaceId: spaceIds.space, userId: member, role: 'writer' },
        { spaceId: spaceIds.groupSpace, groupId: team, role: 'writer' },
        { spaceId: spaceIds.otherSpace, userId: author, role: 'writer' },
      ])
      .execute();

    const ids = new Map<string, string>();
    const names = new Map<string, string>();
    const now = Date.now();
    for (const [index, page] of PAGES.entries()) {
      const at = new Date(now - index * 60_000);
      const { id } = await db
        .insertInto('pages')
        .values({
          slugId: `${tag}${index}`,
          title: `Roadmap ${page.name}`,
          textContent: 'roadmap '.repeat(PAGES.length - index),
          position: `a${index.toString(36).padStart(2, '0')}`,
          parentPageId: page.parent ? ids.get(page.parent) : null,
          spaceId: spaceIds[page.space],
          workspaceId,
          creatorId: author,
          updatedAt: at,
          deletedAt: page.deleted ? at : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      ids.set(page.name, id);
      names.set(id, page.name);

      if (page.access) {
        const { id: pageAccessId } = await db
          .insertInto('pageAccess')
          .values({
            pageId: id,
            workspaceId,
            spaceId: spaceIds[page.space],
            accessLevel: 'restricted',
            creatorId: author,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await db
          .insertInto('pagePermissions')
          .values({ pageAccessId, userId: author, role: 'writer' })
          .execute();
        if (page.access !== 'none') {
          await db
            .insertInto('pagePermissions')
            .values({
              pageAccessId,
              role: 'reader',
              ...(page.access === 'member' ? { userId: member } : { groupId: team }),
            })
            .execute();
        }
      }
    }

    const { id: labelId } = await db
      .insertInto('labels')
      .values({ name: `plans-${tag}`, workspaceId })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('pageLabels')
      .values(
        PAGES.filter((p) => p.label).map((p) => ({
          pageId: ids.get(p.name),
          labelId,
        })),
      )
      .execute();

    const spaceMembers = new SpaceMemberRepo(db as any, null, null, null);
    const permissions = new PagePermissionRepo(db as any, null, null);
    const pages = new PageRepo(db as any, spaceMembers, null, permissions);
    const sidebar: PageService = new (PageService as any)(
      pages,
      permissions,
      undefined,
      db,
    );

    return {
      db,
      pages,
      permissions,
      labels: new LabelRepo(db as any, spaceMembers, permissions),
      search: new SearchService(db as any, pages, null, spaceMembers, permissions),
      sidebar,
      workspaceId,
      member,
      author,
      space: spaceIds.space,
      groupSpace: spaceIds.groupSpace,
      labelId,
      id: (name) => ids.get(name),
      name: (id) => names.get(id),
    };
  };

  const walk = async <T extends { id?: string }>(
    seeded: Seeded,
    limit: number,
    fetch: (pagination: PaginationOptions) => Promise<CursorPaginationResult<T>>,
  ) => {
    const seen: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const { items, meta } = await fetch(pageOf(limit, cursor));
      const ids = items.map((item) => item.id);
      expect(cursorId(meta.prevCursor)).toBe(meta.hasPrevPage ? ids[0] : null);
      expect(cursorId(meta.nextCursor)).toBe(
        meta.hasNextPage ? ids[ids.length - 1] : null,
      );
      seen.push(...ids.map((id) => seeded.name(id)));
      if (!meta.hasNextPage) break;
      expect(ids).toHaveLength(limit);
      cursor = meta.nextCursor;
    }
    return seen;
  };

  it('agrees with the per-page check for every page', async () => {
    await run(async (seeded) => {
      const { db, permissions, member } = seeded;
      const live = await db
        .selectFrom('pages')
        .select('id')
        .where('spaceId', 'in', [seeded.space, seeded.groupSpace])
        .where('deletedAt', 'is', null)
        .execute();
      const names = async (expression: any) =>
        (
          await db
            .selectFrom('pages')
            .select('id')
            .where('spaceId', 'in', [seeded.space, seeded.groupSpace])
            .where('deletedAt', 'is', null)
            .where(expression)
            .execute()
        )
          .map((row) => seeded.name(row.id))
          .sort();

      const filtered = await permissions.filterAccessiblePageIds({
        pageIds: live.map((row) => row.id),
        userId: member,
      });

      expect(filtered.map(seeded.name).sort()).toEqual([...VISIBLE].sort());
      expect(
        await names(
          permissions.canUserAccessPagesExpression(member, [
            seeded.space,
            seeded.groupSpace,
          ]),
        ),
      ).toEqual([...VISIBLE].sort());
      expect(await names(permissions.canUserAccessPageExpression(member))).toEqual(
        [...VISIBLE].sort(),
      );
    });
  });

  it('matches a live share to the page and its current space', async () => {
    await run(async ({ db, workspaceId, space, groupSpace, id }) => {
      const shares = new ShareRepo(db, null);
      const folder = { workspaceId, spaceId: space, id: id('folder') };
      const child = { ...folder, id: id('folder child') };
      expect(await shares.hasShareForPage(folder)).toBe(false);
      const share = await shares.insertShare({
        workspaceId, spaceId: space, pageId: folder.id, key: randomUUID(),
        includeSubPages: false,
      });
      expect(await shares.hasShareForPage(folder)).toBe(true);
      expect(await shares.hasShareForPage(child)).toBe(false);
      await shares.updateShare({ includeSubPages: true }, share.id);
      expect(await shares.hasShareForPage(child)).toBe(true);
      expect(await shares.hasShareForPage({ ...child, spaceId: groupSpace })).toBe(false);
      expect(await shares.hasShareForPage({ ...child, workspaceId: randomUUID() })).toBe(false);
      await shares.deleteShare(share.id);
      expect(await shares.hasShareForPage(child)).toBe(false);
    });
  });

  it('requires current access to every distinct source page', async () => {
    await run(async ({ db, pages, member, workspaceId, id, groupSpace }) => {
      const open = id('open');
      const other = id('group open');
      const allowed = (...ids: string[]) =>
        pages.canAccessAllPages(member, workspaceId, ids);
      expect(await allowed(open, open, other, id('shared child'))).toBe(true);
      expect(await allowed(open, id('closed grandchild'))).toBe(false);
      expect(await allowed(open, id('elsewhere'))).toBe(false);
      expect(await allowed(open, id('trashed open'))).toBe(false);
      expect(await allowed(open, randomUUID())).toBe(false);
      expect(await pages.canAccessAllPages(member, randomUUID(), [open])).toBe(
        false,
      );
      await db
        .updateTable('spaces')
        .set({ archivedAt: new Date() })
        .where('id', '=', groupSpace)
        .execute();
      expect(await allowed(open, other)).toBe(false);
    });
  });

  it('limits analytics to readable pages in the requested workspace and spaces', async () => {
    await run(async (seeded) => {
      const { permissions, member, workspaceId, space, groupSpace } = seeded;
      const readable = async (workspace: string, spaces: string[]) => {
        const pages = await permissions
          .getAccessiblePagesQuery(member, workspace, spaces)
          .execute();
        return pages.map((page) => seeded.name(page.id)).sort();
      };

      expect(await readable(workspaceId, [space, groupSpace])).toEqual(
        [...VISIBLE].sort(),
      );
      expect(await readable(workspaceId, [groupSpace])).toEqual(['group open']);
      expect(await readable(workspaceId, [])).toEqual([]);
      expect(await readable(randomUUID(), [space, groupSpace])).toEqual([]);
    });
  });

  it('lists the live pages a member has no access to', async () => {
    await run(async (seeded) => {
      const { db, permissions, member, space, groupSpace } = seeded;
      const inaccessible = async (spaceIds: string[]) => {
        const ids = await permissions.getInaccessiblePageIds(member, spaceIds);
        const live = await db
          .selectFrom('pages')
          .select('id')
          .where('id', 'in', ids)
          .where('deletedAt', 'is', null)
          .execute();
        return live.map((row) => seeded.name(row.id)).sort();
      };

      expect(await inaccessible([space, groupSpace])).toEqual([
        'closed',
        'closed child',
        'closed grandchild',
        'folder closed child',
        'group closed',
        'group closed child',
        'shared closed child',
      ]);
      expect(await inaccessible([groupSpace])).toEqual([
        'group closed',
        'group closed child',
      ]);
    });
  });

  it('pages through recent pages across spaces', async () => {
    await run(async (seeded) => {
      expect(
        await walk(seeded, 2, (p) => seeded.pages.getRecentPages(seeded.member, p)),
      ).toEqual(VISIBLE);
    });
  });

  it('pages through recent pages in one space', async () => {
    await run(async (seeded) => {
      expect(
        await walk(seeded, 2, (p) =>
          seeded.pages.getRecentPagesInSpace(seeded.space, seeded.member, p),
        ),
      ).toEqual(VISIBLE.filter((name) => name !== 'group open'));
    });
  });

  it('pages through pages a user created', async () => {
    await run(async (seeded) => {
      const { pages, author, member, space } = seeded;
      expect(
        await walk(seeded, 2, (p) => pages.getCreatedByPages(author, member, p)),
      ).toEqual(VISIBLE);
      expect(
        await walk(seeded, 2, (p) =>
          pages.getCreatedByPages(author, member, p, space),
        ),
      ).toEqual(VISIBLE.filter((name) => name !== 'group open'));
    });
  });

  it('pages through trash', async () => {
    await run(async (seeded) => {
      expect(
        await walk(seeded, 1, (p) =>
          seeded.pages.getDeletedPagesInSpace(seeded.space, seeded.member, p),
        ),
      ).toEqual(['trashed open', 'trashed under open']);
    });
  });

  it('pages through labeled pages and counts them', async () => {
    await run(async (seeded) => {
      const { labels, labelId, member, space } = seeded;
      const labeled = (query?: string) =>
        walk(seeded, 1, (pagination) =>
          labels.findPagesByLabelId(labelId, member, { query, pagination }),
        );

      expect(await labeled()).toEqual(['open', 'shared', 'group open']);
      expect(await labeled('open')).toEqual(['open', 'group open']);
      expect(await labeled('closed')).toEqual([]);
      expect(await labels.getLabelPageCountForUser(labelId, member)).toBe(3);
      expect(await labels.getLabelPageCountForUser(labelId, member, space)).toBe(2);
    });
  });

  it('pages through the sidebar', async () => {
    await run(async (seeded) => {
      const { sidebar, space, member } = seeded;
      expect(
        await walk(seeded, 1, (p) =>
          sidebar.getSidebarPages(space, p, undefined, member, true),
        ),
      ).toEqual(['open', 'shared', 'team shared', 'folder']);
      expect(
        await walk(seeded, 1, (p) =>
          sidebar.getSidebarPages(space, p, seeded.id('folder'), member, true),
        ),
      ).toEqual(['folder child']);
    });
  });

  it('searches in full pages', async () => {
    await run(async (seeded) => {
      const { search, member, workspaceId, space } = seeded;
      const collect = async (params: Record<string, unknown>, expected: string[]) => {
        const seen: string[] = [];
        for (let offset = 0; offset < expected.length + 2; offset += 2) {
          const { items } = await search.searchPage(
            { query: 'roadmap', limit: 2, offset, ...params } as any,
            { userId: member, workspaceId },
          );
          expect(items).toHaveLength(
            Math.max(0, Math.min(2, expected.length - offset)),
          );
          seen.push(...items.map((item) => seeded.name(item.id)));
        }
        expect(seen).toEqual(expected);
      };

      await collect({}, VISIBLE);
      await collect(
        { spaceId: space },
        VISIBLE.filter((name) => name !== 'group open'),
      );

      const { items } = await search.searchPage(
        { query: 'roadmap', titleOnly: true, limit: 100 } as any,
        { userId: member, workspaceId },
      );
      expect(items.map((item) => seeded.name(item.id)).sort()).toEqual(
        [...VISIBLE].sort(),
      );
    });
  });

  it('suggests pages in full', async () => {
    await run(async (seeded) => {
      const { pages } = await seeded.search.searchSuggestions(
        { query: 'roadmap', includePages: true, limit: 3 } as any,
        seeded.member,
        seeded.workspaceId,
      );
      expect(pages).toHaveLength(3);
      for (const page of pages) {
        expect(VISIBLE).toContain(seeded.name(page.id));
      }
    });
  });
});
