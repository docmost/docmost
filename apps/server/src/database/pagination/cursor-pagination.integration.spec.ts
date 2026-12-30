import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../types/db.interface';
import { BacklinkRepo } from '../repos/backlink/backlink.repo';
import { LabelRepo } from '../repos/label/label.repo';
import { PagePermissionRepo } from '../repos/page/page-permission.repo';
import { PageRepo } from '../repos/page/page.repo';
import { PublicSpaceRepo } from '../repos/public-space/public-space.repo';
import { ShareRepo } from '../repos/share/share.repo';
import { SpaceMemberRepo } from '../repos/space/space-member.repo';
import { SpaceRepo } from '../repos/space/space.repo';
import { CursorPaginationResult } from './cursor-pagination';
import { PaginationOptions } from './pagination-options';

const databaseUrl = process.env.TEST_DATABASE_URL;

class Rollback extends Error {}

// three rows of one import, others microseconds away, one in the next millisecond
const TIMES = [
  '2026-05-01T10:00:00.000003Z',
  '2026-05-01T10:00:00.000001Z',
  '2026-05-01T10:00:00.000002Z',
  '2026-05-01T10:00:00.000002Z',
  '2026-05-01T10:00:00.000002Z',
  '2026-05-01T10:00:00.000999Z',
  '2026-05-01T10:00:00.001000Z',
];

type Seeded = {
  pageRepo: PageRepo;
  labelRepo: LabelRepo;
  backlinkRepo: BacklinkRepo;
  shareRepo: ShareRepo;
  spaceRepo: SpaceRepo;
  publicSpaceRepo: PublicSpaceRepo;
  workspaceId: string;
  userId: string;
  spaceId: string;
  labelId: string;
  newestFirst: Record<
    'pages' | 'trashedPages' | 'shares' | 'trashedSpaces' | 'publicSpaces',
    string[]
  >;
};

type List = (
  seeded: Seeded,
  pagination: PaginationOptions,
) => Promise<CursorPaginationResult<{ id: string }>>;

const LISTS: [string, keyof Seeded['newestFirst'], List][] = [
  ['recent pages', 'pages', (s, p) => s.pageRepo.getRecentPages(s.userId, p)],
  ['recent pages in a space', 'pages', (s, p) => s.pageRepo.getRecentPagesInSpace(s.spaceId, s.userId, p)],
  ['recent pages by a user', 'pages', (s, p) => s.pageRepo.getRecentPagesByUser(s.userId, s.userId, s.workspaceId, p)],
  ['pages created by a user', 'pages', (s, p) => s.pageRepo.getCreatedByPages(s.userId, s.userId, p)],
  ['pages with a label', 'pages', (s, p) => s.labelRepo.findPagesByLabelId(s.labelId, s.userId, { pagination: p })],
  ['backlinks', 'pages', (s, p) => s.backlinkRepo.findPagesByIdsPaginated(s.newestFirst.pages, p)],
  ['trashed pages', 'trashedPages', (s, p) => s.pageRepo.getDeletedPagesInSpace(s.spaceId, s.userId, p)],
  ['shares', 'shares', (s, p) => s.shareRepo.getShares(s.userId, p)],
  ['trashed spaces', 'trashedSpaces', (s, p) => s.spaceRepo.getTrashedSpaces(s.workspaceId, p)],
  ['published spaces', 'publicSpaces', (s, p) => s.publicSpaceRepo.getPublishedSpaces(s.userId, s.workspaceId, p)],
];

(databaseUrl ? describe : describe.skip)('date-sorted lists in PostgreSQL', () => {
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
    const insert = async (table: any, values: Record<string, unknown>) => {
      const row: any = await db
        .insertInto(table)
        .values(values as any)
        .returning('id' as any)
        .executeTakeFirstOrThrow();
      return row.id as string;
    };
    // one row per time, as text because the driver cuts a Date to milliseconds
    const insertAll = async (
      insertOne: (at: any, index: number) => Promise<string>,
    ) => {
      const rows: { id: string; time: string }[] = [];
      for (const [index, time] of TIMES.entries()) {
        const at = sql`${time}::text::timestamptz`;
        rows.push({ id: await insertOne(at, index), time });
      }
      return rows
        .sort((a, b) => (a.time + a.id < b.time + b.id ? 1 : -1))
        .map((row) => row.id);
    };

    const workspaceId = await insert('workspaces', { name: `lists-${tag}` });
    const userId = await insert('users', {
      email: `user-${tag}@lists.test`,
      workspaceId,
    });
    const space = (name: string, values = {}) =>
      insert('spaces', { name, slug: `${name}-${tag}`, workspaceId, ...values });
    const spaceId = await space('open');
    await insert('spaceMembers', { spaceId, userId, role: 'writer' });
    const labelId = await insert('labels', { name: `label-${tag}`, workspaceId });
    const page = (slug: string, at: any, values = {}) =>
      insert('pages', {
        slugId: `${slug}${tag}`,
        spaceId,
        workspaceId,
        creatorId: userId,
        createdAt: at,
        updatedAt: at,
        ...values,
      });

    const pages = await insertAll((at, i) => page(`p${i}`, at));
    for (const pageId of pages) await insert('pageLabels', { pageId, labelId });

    const spaceMembers = new SpaceMemberRepo(db as any, null, null, null);
    const permissions = new PagePermissionRepo(db as any, null, null);
    return {
      pageRepo: new PageRepo(db as any, spaceMembers, null, permissions),
      labelRepo: new LabelRepo(db as any, spaceMembers, permissions),
      backlinkRepo: new BacklinkRepo(db as any, spaceMembers),
      shareRepo: new ShareRepo(db as any, spaceMembers, permissions),
      spaceRepo: new SpaceRepo(db as any, null),
      publicSpaceRepo: new PublicSpaceRepo(db as any),
      workspaceId,
      userId,
      spaceId,
      labelId,
      newestFirst: {
        pages,
        trashedPages: await insertAll((at, i) =>
          page(`t${i}`, at, { deletedAt: at }),
        ),
        shares: await insertAll((at, i) =>
          insert('shares', {
            key: `${i}${tag}`,
            pageId: pages[i],
            spaceId,
            workspaceId,
            updatedAt: at,
          }),
        ),
        trashedSpaces: await insertAll((at, i) =>
          space(`trashed${i}`, { deletedAt: at }),
        ),
        publicSpaces: await insertAll(async (at, i) =>
          insert('publicSpaces', {
            spaceId: await space(`public${i}`),
            workspaceId,
            enabled: true,
            updatedAt: at,
          }),
        ),
      },
    };
  };

  it.each(LISTS)('returns every row of %s once, in both directions', (_name, rows, list) =>
    run(async (seeded) => {
      const expected = seeded.newestFirst[rows];

      for (let limit = 1; limit <= expected.length; limit++) {
        const fetch = (cursors: Partial<PaginationOptions> = {}) =>
          list(seeded, Object.assign(new PaginationOptions(), { limit, ...cursors }));
        let page = await fetch();

        const forward = page.items.map((row) => row.id);
        while (page.meta.nextCursor && forward.length <= expected.length) {
          page = await fetch({ cursor: page.meta.nextCursor });
          forward.push(...page.items.map((row) => row.id));
        }
        expect({ limit, forward }).toEqual({ limit, forward: expected });

        const backward = page.items.map((row) => row.id);
        while (page.meta.prevCursor && backward.length <= expected.length) {
          page = await fetch({ beforeCursor: page.meta.prevCursor });
          backward.unshift(...page.items.map((row) => row.id));
        }
        expect({ limit, backward }).toEqual({ limit, backward: expected });
      }
    }),
  );
});
