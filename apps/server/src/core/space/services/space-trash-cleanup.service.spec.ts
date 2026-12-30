import { NotFoundException } from '@nestjs/common';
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
import { SpaceTrashCleanupService } from './space-trash-cleanup.service';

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

function buildService(workspaceRows: Record<string, unknown>[]) {
  const { db } = buildDb(workspaceRows);
  const spaceRepo = { getTrashedSpaceIdsBefore: jest.fn() };
  const spaceService = { permanentlyDeleteSpace: jest.fn() };
  const service = new SpaceTrashCleanupService(
    db as any,
    spaceRepo as any,
    spaceService as any,
  );
  return { service, spaceRepo, spaceService };
}

describe('SpaceTrashCleanupService', () => {
  it('purges spaces trashed before the workspace retention, as the system', async () => {
    const { service, spaceRepo, spaceService } = buildService([
      { id: 'ws-1', trash_retention_days: 7 },
    ]);
    spaceRepo.getTrashedSpaceIdsBefore.mockResolvedValue(['space-1', 'space-2']);

    await service.cleanupExpiredSpaces();

    const [, before] = spaceRepo.getTrashedSpaceIdsBefore.mock.calls[0];
    expect(Date.now() - before.getTime()).toBeGreaterThanOrEqual(
      7 * DAY_MS - 1000,
    );
    expect(Date.now() - before.getTime()).toBeLessThan(7 * DAY_MS + 60_000);
    expect(spaceService.permanentlyDeleteSpace).toHaveBeenCalledWith(
      'space-1',
      'ws-1',
      { bySystem: true, trashedBefore: before },
    );
    expect(spaceService.permanentlyDeleteSpace).toHaveBeenCalledWith(
      'space-2',
      'ws-1',
      { bySystem: true, trashedBefore: before },
    );
  });

  it('keeps trashed spaces 30 days when the workspace sets no retention', async () => {
    const { service, spaceRepo } = buildService([
      { id: 'ws-1', trash_retention_days: null },
    ]);
    spaceRepo.getTrashedSpaceIdsBefore.mockResolvedValue([]);

    await service.cleanupExpiredSpaces();

    const [, before] = spaceRepo.getTrashedSpaceIdsBefore.mock.calls[0];
    expect(Math.round((Date.now() - before.getTime()) / DAY_MS)).toBe(30);
  });

  it('keeps purging when one space fails', async () => {
    const { service, spaceRepo, spaceService } = buildService([
      { id: 'ws-1', trash_retention_days: 30 },
    ]);
    spaceRepo.getTrashedSpaceIdsBefore.mockResolvedValue(['space-1', 'space-2']);
    spaceService.permanentlyDeleteSpace.mockRejectedValueOnce(
      new Error('boom'),
    );

    await service.cleanupExpiredSpaces();

    expect(spaceService.permanentlyDeleteSpace).toHaveBeenCalledTimes(2);
  });

  it('keeps purging when another instance already purged a space', async () => {
    const { service, spaceRepo, spaceService } = buildService([
      { id: 'ws-1', trash_retention_days: 30 },
    ]);
    spaceRepo.getTrashedSpaceIdsBefore.mockResolvedValue(['space-1', 'space-2']);
    spaceService.permanentlyDeleteSpace.mockRejectedValueOnce(
      new NotFoundException('Space not found'),
    );

    await service.cleanupExpiredSpaces();

    expect(spaceService.permanentlyDeleteSpace).toHaveBeenCalledTimes(2);
  });

  it('caps an oversized retention at 100 years', async () => {
    const { service, spaceRepo } = buildService([
      { id: 'ws-1', trash_retention_days: 1e12 },
    ]);
    spaceRepo.getTrashedSpaceIdsBefore.mockResolvedValue([]);

    await service.cleanupExpiredSpaces();

    const [, before] = spaceRepo.getTrashedSpaceIdsBefore.mock.calls[0];
    expect(Math.round((Date.now() - before.getTime()) / DAY_MS)).toBe(36500);
  });
});
