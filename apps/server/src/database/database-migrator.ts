import {
  Kysely,
  Migrator,
  type MigratorProps,
  type MigrationResult,
  type MigrationResultSet,
  type NoMigrations,
} from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { setTimeout as delay } from 'node:timers/promises';

const pageProperties = '20261204T020515-page-properties';

export class DatabaseMigrator extends Migrator {
  constructor(
    private readonly options: MigratorProps,
    private readonly databaseUrl: string,
  ) {
    super(options);
  }

  migrateUp() {
    return this.forward('up');
  }

  migrateToLatest() {
    return this.forward('latest');
  }

  migrateTo(target: string | NoMigrations) {
    return typeof target === 'string'
      ? this.forward('target', target)
      : super.migrateTo(target);
  }

  private async forward(
    command: 'up' | 'latest' | 'target',
    target?: string,
  ): Promise<MigrationResultSet> {
    const finish = (migrator: Migrator) => {
      if (command === 'up') return migrator.migrateUp();
      if (command === 'target') return migrator.migrateTo(target);
      return migrator.migrateToLatest();
    };
    const pendingSteps = async (migrator: Migrator) => {
      const pending = (await migrator.getMigrations()).filter(
        (m) => !m.executedAt,
      );
      if (command === 'up') return pending.slice(0, 1);
      if (command === 'target')
        return pending.slice(
          0,
          pending.findIndex((m) => m.name === target) + 1,
        );
      return pending;
    };
    try {
      const ordinary = new Migrator(this.options);
      const steps = await pendingSteps(ordinary);
      if (!steps.some((m) => m.name === pageProperties)) {
        const result = await finish(ordinary);
        // Concurrent single-step commands can advance to the online migration after our initial read.
        const reachedOnline = result.results?.some(
          (m) =>
            m.migrationName === pageProperties &&
            m.direction === 'Up' &&
            m.status === 'Error',
        );
        if (!reachedOnline) return result;
      }
      return await this.withOnlineLock(async (db) => {
        const options = { ...this.options, db };
        const transactional = new Migrator(options);
        // Another deployment may have finished while this one was waiting.
        const remaining = await pendingSteps(transactional);
        const index = remaining.findIndex((m) => m.name === pageProperties);
        if (index < 0) return finish(transactional);
        const results: MigrationResult[] = [];
        if (index > 0) {
          const before = await transactional.migrateTo(
            remaining[index - 1].name,
          );
          if (before.error) return before;
          results.push(...before.results);
        }
        const online = new Migrator({ ...options, disableTransactions: true });
        const current = await online.migrateTo(pageProperties);
        results.push(...(current.results ?? []));
        if (current.error || index === remaining.length - 1)
          return { results, error: current.error };
        const after = await finish(transactional);
        return {
          results: [...results, ...(after.results ?? [])],
          error: after.error,
        };
      });
    } catch (error) {
      return { error };
    }
  }

  private async withOnlineLock(
    run: (worker: Kysely<any>) => Promise<MigrationResultSet>,
  ): Promise<MigrationResultSet> {
    // Only this upgrade needs two simultaneous backends, independent of DATABASE_MAX_POOL.
    const pool = postgres(this.databaseUrl, { max: 2, onnotice: () => {} });
    const worker = new Kysely<any>({
      dialect: new PostgresJSDialect({ postgres: pool }),
      plugins: [...this.options.db.getExecutor().plugins],
    });
    try {
      while (true) {
        let timedOut = false;
        const timeout = setTimeout(() => {
          timedOut = true;
          void pool.end({ timeout: 0 });
        }, 10_000);
        try {
          const result = await pool.begin(
            'isolation level read committed',
            async (coordinator) => {
              // A waiting SELECT or repeatable-read snapshot can deadlock with a concurrent index build.
              const [row] = await coordinator.unsafe(
                "SELECT pg_try_advisory_xact_lock(hashtextextended('docmost:online-migrations', 0)) AS locked",
              );
              if (!row.locked) return null;
              await coordinator.unsafe(
                'SET LOCAL idle_in_transaction_session_timeout = 0',
              );
              await pool`SELECT 1`;
              clearTimeout(timeout);
              return run(worker);
            },
          );
          if (result) return result;
        } catch (error) {
          if (timedOut)
            throw new Error(
              'The page properties upgrade needs two PostgreSQL connections. Set DATABASE_URL to the direct PostgreSQL endpoint for a one-off `node dist/database/migrate.js latest` from the server directory, then start the application with its normal pooled URL.',
            );
          throw error;
        } finally {
          clearTimeout(timeout);
        }
        await delay(250);
      }
    } finally {
      // If the coordinator disconnects, terminate its worker before it can run another phase.
      await pool.end({ timeout: 0 });
    }
  }
}
