import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { ShareRepo } from '@docmost/db/repos/share/share.repo';
import type { DbInterface } from '@docmost/db/types/db.interface';
import type { Share } from '@docmost/db/types/entity.types';
import { ShareService } from './share.service';

const databaseUrl = process.env.SHARE_TEST_DATABASE_URL;

(databaseUrl ? it : it.skip)(
  'returns one public link when two requests share the same page concurrently',
  async () => {
    const workspaceId = randomUUID();
    const pg = postgres(databaseUrl, {
      connection: { application_name: workspaceId },
    });
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({ postgres: pg }),
      plugins: [new CamelCasePlugin()],
    });
    const shares = new ShareRepo(db, null, null);
    const service = new ShareService(
      shares,
      new PageRepo(db, null, null, null),
      null,
      db,
      null,
      null,
      null,
      null,
    );
    let requests: Promise<PromiseSettledResult<Share>[]>;
    try {
      await db.insertInto('workspaces').values({ id: workspaceId }).execute();
      const { id: authUserId } = await db
        .insertInto('users')
        .values({ workspaceId, email: `${workspaceId}@example.test` })
        .returning('id')
        .executeTakeFirstOrThrow();
      const { id: spaceId } = await db
        .insertInto('spaces')
        .values({ workspaceId, slug: randomUUID() })
        .returning('id')
        .executeTakeFirstOrThrow();
      const page = await db
        .insertInto('pages')
        .values({ workspaceId, spaceId, slugId: randomUUID() })
        .returningAll()
        .executeTakeFirstOrThrow();
      const create = (includeSubPages: boolean) =>
        service.createShare({
          workspaceId,
          authUserId,
          page,
          createShareDto: {
            pageId: page.id,
            includeSubPages,
            searchIndexing: !includeSubPages,
          },
        });

      // Hold the page until both requests are queued, even on a slow runner.
      await db.transaction().execute(async (trx) => {
        await sql`SELECT id FROM pages WHERE id = ${page.id} FOR UPDATE`.execute(
          trx,
        );
        requests = Promise.allSettled([create(true), create(false)]);
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const [{ waiting }] = await pg`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE application_name = ${workspaceId} AND wait_event_type = 'Lock'
          `;
          if (waiting === 2) return;
          await delay(10);
        }
        throw new Error('Timed out waiting for both share requests');
      });

      const results = await requests;
      const rows = await db
        .selectFrom('shares')
        .selectAll()
        .where('pageId', '=', page.id)
        .execute();
      expect(rows).toHaveLength(1);
      expect(results).toEqual([
        { status: 'fulfilled', value: rows[0] },
        { status: 'fulfilled', value: rows[0] },
      ]);
      expect(rows[0].searchIndexing).toBe(!rows[0].includeSubPages);
    } finally {
      await requests;
      await db
        .deleteFrom('workspaces')
        .where('id', '=', workspaceId)
        .execute()
        .finally(() => db.destroy());
    }
  },
);
