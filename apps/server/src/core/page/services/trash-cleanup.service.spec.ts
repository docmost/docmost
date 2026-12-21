import {
  CamelCasePlugin,
  CompiledQuery,
  DatabaseConnection,
  Driver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  QueryResult,
} from 'kysely';
import { TrashCleanupService } from './trash-cleanup.service';

const WORKSPACE_ROWS = [{ id: 'ws-1', trash_retention_days: 30 }];
const DAY_MS = 24 * 60 * 60 * 1000;

// answers the workspaces query with the given rows and records every query
function buildDb(workspaceRows: Record<string, unknown>[]) {
  const queries: CompiledQuery[] = [];
  const connection: DatabaseConnection = {
    async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
      queries.push(query);
      const rows = query.sql.includes('from "workspaces"')
        ? workspaceRows
        : [];
      return { rows: rows as R[] };
    },
    async *streamQuery() {
      yield* [];
    },
  };
  const driver: Driver = {
    init: async () => undefined,
    acquireConnection: async () => connection,
    beginTransaction: async () => undefined,
    commitTransaction: async () => undefined,
    rollbackTransaction: async () => undefined,
    releaseConnection: async () => undefined,
    destroy: async () => undefined,
  };
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    plugins: [new CamelCasePlugin()],
  });
  return { db, queries };
}

describe('TrashCleanupService', () => {
  it('skips pages in trashed spaces when purging old page trash', async () => {
    const { db, queries } = buildDb(WORKSPACE_ROWS);
    const service = new TrashCleanupService(db as any, {} as any);

    await service.cleanupOldTrash();

    const pageQuery = queries.find((q) => q.sql.includes('from "pages"'))!;
    expect(pageQuery.sql).toContain('"spaces"."deleted_at" is null');
  });

  it('caps an oversized retention at 100 years', async () => {
    const { db, queries } = buildDb([
      { id: 'ws-1', trash_retention_days: 1e12 },
    ]);
    const service = new TrashCleanupService(db as any, {} as any);

    await service.cleanupOldTrash();

    const pageQuery = queries.find((q) => q.sql.includes('from "pages"'))!;
    const cutoff = pageQuery.parameters.find((p) => p instanceof Date) as Date;
    expect(Math.round((Date.now() - cutoff.getTime()) / DAY_MS)).toBe(36500);
  });
});
