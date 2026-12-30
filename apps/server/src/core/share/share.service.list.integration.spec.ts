import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import type { DbInterface } from '@docmost/db/types/db.interface';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { ShareRepo } from '@docmost/db/repos/share/share.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { ShareService } from './share.service';

const databaseUrl = process.env.TEST_DATABASE_URL;

class Rollback extends Error {}

const cursorId = (cursor: string | null) =>
  cursor
    ? new URLSearchParams(Buffer.from(cursor, 'base64url').toString('utf8')).get(
        'id',
      )
    : null;

// every page has a share; newest first
const PAGES: {
  name: string;
  space: 'space' | 'groupSpace' | 'archivedSpace' | 'otherSpace';
  parent?: string;
  deleted?: boolean;
  access?: 'none' | 'member' | 'group';
}[] = [
  { name: 'closed', space: 'space', access: 'none' },
  { name: 'closed child', space: 'space', parent: 'closed' },
  { name: 'closed grandchild', space: 'space', parent: 'closed child' },
  { name: 'open', space: 'space' },
  { name: 'group closed', space: 'groupSpace', access: 'none' },
  { name: 'shared', space: 'space', access: 'member' },
  { name: 'shared closed child', space: 'space', parent: 'shared', access: 'none' },
  { name: 'shared child', space: 'space', parent: 'shared' },
  { name: 'trashed closed', space: 'space', deleted: true, access: 'none' },
  { name: 'trashed under closed', space: 'space', parent: 'closed', deleted: true },
  { name: 'trashed open', space: 'space', deleted: true },
  { name: 'team shared', space: 'space', access: 'group' },
  { name: 'team shared child', space: 'space', parent: 'team shared' },
  { name: 'group open', space: 'groupSpace' },
  { name: 'archived closed', space: 'archivedSpace', access: 'none' },
  { name: 'archived open', space: 'archivedSpace' },
  { name: 'elsewhere', space: 'otherSpace' },
  { name: 'last closed', space: 'space', access: 'none' },
];

const VISIBLE = [
  'open',
  'shared',
  'shared child',
  'trashed open',
  'team shared',
  'team shared child',
  'group open',
  'archived open',
];

(databaseUrl ? describe : describe.skip)('share list in PostgreSQL', () => {
  const seed = async (db: Kysely<DbInterface>) => {
    const tag = Math.random().toString(36).slice(2, 8);
    const { id: workspaceId } = await db
      .insertInto('workspaces')
      .values({ name: `share-list-${tag}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    const user = async (name: string) =>
      (
        await db
          .insertInto('users')
          .values({ email: `${name}-${tag}@share-list.test`, name, workspaceId })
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
    for (const name of ['space', 'groupSpace', 'archivedSpace', 'otherSpace']) {
      spaceIds[name] = (
        await db
          .insertInto('spaces')
          .values({
            name,
            slug: `${name}-${tag}`.toLowerCase(),
            workspaceId,
            archivedAt: name === 'archivedSpace' ? new Date() : null,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    }
    await db
      .insertInto('spaceMembers')
      .values([
        { spaceId: spaceIds.space, userId: member, role: 'writer' },
        { spaceId: spaceIds.groupSpace, groupId: team, role: 'writer' },
        { spaceId: spaceIds.archivedSpace, userId: member, role: 'writer' },
        { spaceId: spaceIds.otherSpace, userId: author, role: 'writer' },
      ])
      .execute();

    const pageIds = new Map<string, string>();
    const names = new Map<string, string>();
    const now = Date.now();
    for (const [index, page] of PAGES.entries()) {
      const at = new Date(now - index * 60_000);
      const spaceId = spaceIds[page.space];
      const { id: pageId } = await db
        .insertInto('pages')
        .values({
          slugId: `${tag}${index}`,
          title: page.name,
          parentPageId: page.parent ? pageIds.get(page.parent) : null,
          spaceId,
          workspaceId,
          creatorId: author,
          deletedAt: page.deleted ? at : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      pageIds.set(page.name, pageId);
      const { id: shareId } = await db
        .insertInto('shares')
        .values({
          key: `${tag}${index}`,
          pageId,
          spaceId,
          workspaceId,
          creatorId: author,
          updatedAt: at,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      names.set(shareId, page.name);

      if (page.access) {
        const { id: pageAccessId } = await db
          .insertInto('pageAccess')
          .values({
            pageId,
            workspaceId,
            spaceId,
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

    const permissions = new PagePermissionRepo(db as any, null, null);
    const shares = new ShareRepo(
      db as any,
      new SpaceMemberRepo(db as any, null, null, null),
      permissions,
    );
    const service: ShareService = new (ShareService as any)(
      shares,
      undefined,
      permissions,
    );
    return { service, member, name: (id: string) => names.get(id) };
  };

  it('pages through shares', async () => {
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
          const { service, member, name } = await seed(trx as any);
          const walk = async () => {
            const seen: string[] = [];
            let cursor: string | undefined;
            for (;;) {
              const { items, meta } = await service.getShares(
                member,
                Object.assign(new PaginationOptions(), { limit: 2, cursor }),
              );
              const ids = items.map((share) => share.id);
              expect(cursorId(meta.prevCursor)).toBe(
                meta.hasPrevPage ? ids[0] : null,
              );
              expect(cursorId(meta.nextCursor)).toBe(
                meta.hasNextPage ? ids[ids.length - 1] : null,
              );
              expect(items.map((share: any) => share.page.title)).toEqual(
                ids.map(name),
              );
              seen.push(...ids.map(name));
              if (!meta.hasNextPage) break;
              expect(ids).toHaveLength(2);
              cursor = meta.nextCursor;
            }
            return seen;
          };

          expect(await walk()).toEqual(VISIBLE);

          await trx
            .deleteFrom('shares')
            .where('pageId', 'in', (eb) =>
              eb
                .selectFrom('pages')
                .select('pages.id')
                .where('pages.deletedAt', 'is not', null),
            )
            .execute();
          expect(await walk()).toEqual(
            VISIBLE.filter((title) => title !== 'trashed open'),
          );
          throw new Rollback();
        })
        .catch((err) => {
          if (!(err instanceof Rollback)) throw err;
        });
    } finally {
      await db.destroy();
    }
  });
});
