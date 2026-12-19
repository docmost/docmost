import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../types/db.interface';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PageRepo } from './page.repo';
import { PageHistoryRepo } from './page-history.repo';
import { WatcherRepo } from '../watcher/watcher.repo';
import { WatcherService } from '../../../core/watcher/watcher.service';

const databaseUrl = process.env.PAGE_HISTORY_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('page history in PostgreSQL', () => {
  let db: Kysely<DbInterface>;

  beforeAll(() => {
    db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({
        postgres: postgres(databaseUrl, { max: 1 }),
      }),
      plugins: [new CamelCasePlugin()],
    });
  });

  afterAll(() => db.destroy());

  it('merges credits in first-seen order and only consumes them on commit', async () => {
    await db.transaction().execute(async (trx) => {
      await sql`create temporary table pages
          (like public.pages including defaults including indexes) on commit drop`.execute(
        trx,
      );
      await sql`create temporary table page_history_pending
          (like public.page_history_pending including indexes) on commit drop`.execute(
        trx,
      );
      const pages = new PageRepo(trx, null, new EventEmitter2(), null);
      const userId = randomUUID();
      const editor = { userId, source: 'editor' } as const;
      const claude = { userId, source: 'mcp', client: 'claude' } as const;
      const chatgpt = { userId, source: 'mcp', client: 'chatgpt' } as const;
      const ai = { userId: randomUUID(), source: 'docmost_ai' } as const;
      const page = await pages.insertPage({
        workspaceId: randomUUID(),
        spaceId: randomUUID(),
        slugId: randomUUID(),
        pendingHistoryAttributions: [editor, editor],
      });
      expect(page).not.toHaveProperty('pendingHistoryAttributions');
      expect(
        await trx
          .selectFrom('pageHistoryPending')
          .select('attributions')
          .where('pageId', '=', page.id)
          .executeTakeFirstOrThrow(),
      ).toEqual({ attributions: [editor] });
      const result = await pages.updatePage(
        {
          title: 'Changed',
          pendingHistoryAttributions: [claude, editor, chatgpt],
        },
        page.id,
        trx,
      );
      expect(result.numUpdatedRows).toBe(1n);
      await pages.updatePage(
        {
          title: 'Updated',
          pendingHistoryAttributions: [ai, claude],
        },
        page.id,
        trx,
      );
      await pages.updatePage({ icon: 'star' }, page.id, trx);
      const expected = [editor, claude, chatgpt, ai];
      await sql`savepoint before_snapshot`.execute(trx);
      expect(await pages.takePendingAttributions(page.id, trx)).toEqual(
        expected,
      );
      await sql`rollback to before_snapshot`.execute(trx);
      expect(await pages.takePendingAttributions(page.id, trx)).toEqual(
        expected,
      );
      expect(await pages.takePendingAttributions(page.id, trx)).toEqual([]);
    });
  });

  it('records every batch of attributed copies and cascades hard deletion', async () => {
    await db.transaction().execute(async (trx) => {
      await sql`create temporary table pages
        (like public.pages including defaults including indexes) on commit drop`.execute(
        trx,
      );
      await sql`create temporary table page_history_pending
        (like public.page_history_pending including indexes,
        foreign key (page_id) references pages(id) on delete cascade) on commit drop`.execute(
        trx,
      );
      const pages = new PageRepo(trx, null, new EventEmitter2(), null);
      const edit = {
        userId: randomUUID(),
        source: 'mcp',
        client: 'claude',
      } as const;
      const workspaceId = randomUUID();
      const spaceId = randomUUID();
      const copies = Array.from({ length: 1001 }, () => ({
        id: randomUUID(),
        workspaceId,
        spaceId,
        slugId: randomUUID(),
      }));
      await pages.insertPageCopies(copies, edit, trx);
      const pending = await trx
        .selectFrom('pageHistoryPending')
        .selectAll()
        .execute();
      expect(pending).toHaveLength(copies.length);
      expect(
        pending.every(
          (p) => Array.isArray(p.attributions) && p.attributions.length === 1,
        ),
      ).toBe(true);
      expect(
        pending.find((row) => row.pageId === copies[1000].id).attributions,
      ).toEqual([edit]);
      await trx.deleteFrom('pages').execute();
      expect(
        await trx.selectFrom('pageHistoryPending').select('pageId').execute(),
      ).toEqual([]);
    });
  });

  it('respects membership and mutes when history adds watchers after a move', async () => {
    await db.transaction().execute(async (trx) => {
      for (const table of ['pages', 'watchers', 'space_members', 'group_users']) {
        const name = sql.id(table);
        await sql`create temporary table ${name}
          (like public.${name} including defaults including indexes)
          on commit drop`.execute(trx);
      }

      const workspaceId = randomUUID();
      const original = randomUUID();
      const spaceId = randomUUID();
      const groupId = randomUUID();
      const [muted, removed, direct, indirect] = Array.from({ length: 4 }, () =>
        randomUUID(),
      );
      const { id } = await trx
        .insertInto('pages')
        .values({ workspaceId, spaceId: original, slugId: randomUUID() })
        .returning('id')
        .executeTakeFirstOrThrow();
      const watchers = new WatcherService(new WatcherRepo(trx), null);
      await watchers.unwatchPage(muted, id, original, workspaceId);
      await watchers.watchPage(removed, id, original, workspaceId);
      await trx.insertInto('spaceMembers').values([
        { spaceId, userId: direct, role: 'writer' },
        { spaceId, groupId, role: 'writer' },
        { spaceId: original, userId: removed, role: 'writer' },
      ]).execute();
      await trx.insertInto('groupUsers').values({ groupId, userId: indirect }).execute();
      await trx.updateTable('pages').set({ spaceId }).where('id', '=', id).execute();
      await watchers.movePageWatchersToSpace([id], spaceId, { trx });

      await watchers.addPageWatchers([removed], id, original, workspaceId);
      await trx.insertInto('spaceMembers').values({ spaceId, userId: muted, role: 'writer' }).execute();
      await watchers.addPageWatchers(
        [muted, removed, direct, indirect],
        id,
        spaceId,
        workspaceId,
        trx,
      );
      expect((await watchers.getPageWatcherIds(id)).sort()).toEqual(
        [direct, indirect].sort(),
      );
      await watchers.watchPage(muted, id, spaceId, workspaceId);
      expect(await watchers.isWatchingPage(muted, id)).toBe(true);
    });
  });

  it('recovers only due pages and resumes across equal timestamps', async () => {
    await db.transaction().execute(async (trx) => {
      await sql`create temporary table page_history_pending
          (like public.page_history_pending including indexes) on commit drop`.execute(
        trx,
      );
      const pages = new PageRepo(trx, null, new EventEmitter2(), null);
      const ids = Array.from({ length: 5 }, () => randomUUID()).sort();
      const ago = (ms: number) => new Date(1_000_000 - ms);
      const pending = (id: string, lastEdit: number, created: number) => ({
        pageId: id,
        updatedAt: ago(lastEdit),
        pageCreatedAt: ago(created),
        attributions: [],
      });
      await trx
        .insertInto('pageHistoryPending')
        .values([
          pending(ids[0], 310_000, 900_000),
          pending(ids[1], 310_000, 900_000),
          pending(ids[2], 60_000, 70_000),
          pending(ids[3], 60_000, 900_000),
          pending(ids[4], 59_999, 70_000),
        ])
        .execute();
      const opts = {
        fastCutoff: ago(60_000),
        cutoff: ago(300_000),
        fastThreshold: 300_000,
        limit: 1,
      };
      const [first] = await pages.findOverdueHistory(opts);
      expect(first.id).toBe(ids[0]);
      const rest = await pages.findOverdueHistory({
        ...opts,
        limit: 10,
        after: first,
      });
      expect(rest.map((p) => p.id)).toEqual([ids[1], ids[2]]);
    });
  });

  it('orders snapshots by insertion even when the recorder transaction started first', async () => {
    await db.transaction().execute(async (trx) => {
      await sql`create temporary table pages
          (like public.pages including defaults) on commit drop`.execute(trx);
      await sql`create temporary table page_history
          (like public.page_history including defaults) on commit drop`.execute(
        trx,
      );
      const current = { type: 'doc', content: [{ type: 'paragraph' }] };
      const page = await trx
        .insertInto('pages')
        .values({
          workspaceId: randomUUID(),
          spaceId: randomUUID(),
          slugId: randomUUID(),
          content: current,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      const repo = new PageHistoryRepo(db);
      const first = await repo.findHistoryComparison(page.id, trx);
      expect(first.lastId).toBeNull();
      expect(first.content).toEqual(current);

      const previous = { ...page, content: { type: 'doc', content: [] } };
      const baseline = await repo.saveHistory(previous, { trx });
      const comparison = await repo.findHistoryComparison(page.id, trx);
      expect(comparison.lastId).toBe(baseline.id);
      expect(comparison.lastContent).toEqual(previous.content);
      expect(comparison.content).toEqual(current);

      // Model a version another transaction saved after ours began but
      // before we acquired the page lock.
      await trx
        .updateTable('pageHistory')
        .set({ createdAt: sql<Date>`statement_timestamp()` })
        .where('id', '=', baseline.id)
        .execute();

      const saved = await repo.saveHistory(previous, {
        copyCurrentContent: true,
        trx,
      });
      const latest = await repo.findPageLastHistory(page.id, {
        includeContent: true,
        trx,
      });
      expect(latest.id).toBe(saved.id);
      expect(latest.content).toEqual(current);
    });
  });
});
