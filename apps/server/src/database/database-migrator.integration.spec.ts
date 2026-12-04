import { randomUUID } from 'node:crypto';
import { Kysely, Migrator, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { DatabaseMigrator } from './database-migrator';

const url = process.env.PAGE_PROPERTIES_TEST_DATABASE_URL;
const describeWithPostgres = url ? describe : describe.skip;

describeWithPostgres('online page properties migration', () => {
  it('resumes interrupted phases, serializes deploys and rolls back later transactional DDL', async () => {
    const schema = `online_${randomUUID().replaceAll('-', '')}`;
    const scopedUrl = new URL(url);
    scopedUrl.searchParams.set('search_path', schema);
    const pg = postgres(url, {
      max: 1,
      connection: { search_path: schema },
      onnotice: () => {},
    });
    const db = new Kysely<any>({
      dialect: new PostgresJSDialect({ postgres: pg }),
    });
    const feature = '20261204T020515-page-properties';
    let onlineAttempts = 0;
    let failFollowing = true;
    const released = {
      '20261122-before': {
        up: async (trx: Kysely<any>) => {
          expect(trx.isTransaction).toBe(true);
          await sql`CREATE TABLE items (id integer)`.execute(trx);
        },
      },
    };
    const provider = {
      getMigrations: async () => ({
        ...released,
        [feature]: {
          up: async (connection) => {
            expect(connection.isTransaction).toBe(false);
            await sql`CREATE INDEX CONCURRENTLY IF NOT EXISTS by_item ON items (id)`.execute(
              connection,
            );
            if (++onlineAttempts === 1)
              throw new Error('interrupted online phase');
            await db.connection().execute(async (oldServer) => {
              await sql`SET lock_timeout = '1s'`.execute(oldServer);
              try {
                const legacy = new Migrator({
                  db: oldServer,
                  provider: { getMigrations: async () => released },
                  migrationTableSchema: schema,
                });
                expect(await legacy.migrateToLatest()).toEqual({ results: [] });
              } finally {
                await sql`RESET lock_timeout`.execute(oldServer);
              }
            });
          },
        },
        [feature + '-after']: {
          up: async (trx) => {
            expect(trx.isTransaction).toBe(true);
            await sql`CREATE TABLE later (id integer)`.execute(trx);
            if (failFollowing) throw new Error('failed later migration');
          },
        },
      }),
    };
    const options = { db, provider, migrationTableSchema: schema };
    const migrator = new DatabaseMigrator(options, scopedUrl.toString());
    // Ordinary commands must work even when the upgrade-specific connections are unavailable.
    const ordinary = new DatabaseMigrator(
      options,
      'postgresql://127.0.0.1:1/unreachable',
    );
    try {
      await pg.unsafe(`CREATE SCHEMA ${schema}`);
      expect((await ordinary.migrateUp()).error).toBeUndefined();
      const interrupted = await migrator.migrateToLatest();
      expect(interrupted.error).toEqual(new Error('interrupted online phase'));
      expect(await pg`SELECT name FROM kysely_migration`).toEqual([
        { name: '20261122-before' },
      ]);
      const resumed = await migrator.migrateToLatest();
      expect(resumed.error).toEqual(new Error('failed later migration'));
      expect(await pg`SELECT to_regclass('later') AS relation`).toEqual([
        { relation: null },
      ]);
      expect(await pg`SELECT count(*)::int AS n FROM kysely_migration`).toEqual(
        [{ n: 2 }],
      );
      failFollowing = false;
      const results = await Promise.all([
        ordinary.migrateToLatest(),
        ordinary.migrateToLatest(),
      ]);
      expect(results.every((result) => !result.error)).toBe(true);
      expect(results.flatMap((result) => result.results)).toHaveLength(1);
      expect(onlineAttempts).toBe(2);
    } finally {
      await pg.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await db.destroy();
    }
  }, 60_000);
});
