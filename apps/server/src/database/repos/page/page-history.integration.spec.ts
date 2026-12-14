import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../types/db.interface';
import { PageHistoryRepo } from './page-history.repo';

const databaseUrl = process.env.PAGE_HISTORY_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('page history in PostgreSQL', () => {
  it('orders snapshots by insertion even when the recorder transaction started first', async () => {
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({
        postgres: postgres(databaseUrl, { max: 1 }),
      }),
      plugins: [new CamelCasePlugin()],
    });
    try {
      await db.transaction().execute(async (trx) => {
        await sql`create temporary table pages
          (like public.pages including defaults) on commit drop`.execute(trx);
        await sql`create temporary table page_history
          (like public.page_history including defaults) on commit drop`.execute(trx);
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
    } finally {
      await db.destroy();
    }
  });
});
