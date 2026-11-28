import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { SpaceRepo } from './space.repo';

function buildRepo() {
  const queries: CompiledQuery[] = [];
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    plugins: [new CamelCasePlugin()],
    log: (event) => {
      if (event.level === 'query') queries.push(event.query);
    },
  });
  const repo = new SpaceRepo(db as any, {} as any);
  return { repo, queries };
}

const SPACE_ID = '0192d3a4-5b6c-7d8e-9f01-23456789abcd';

describe('SpaceRepo trashed spaces', () => {
  let repo: SpaceRepo;
  let queries: CompiledQuery[];

  beforeEach(() => {
    ({ repo, queries } = buildRepo());
  });

  it('hides trashed spaces from findById unless asked', async () => {
    await repo.findById(SPACE_ID, 'ws-1');
    expect(queries[queries.length - 1].sql).toContain('"spaces"."deleted_at" is null');
    await repo.findById(SPACE_ID, 'ws-1', { includeDeleted: true });
    expect(queries[queries.length - 1].sql).not.toContain('deleted_at');
  });

  it('hides trashed spaces from findBySlug unless asked', async () => {
    await repo.findBySlug('eng', 'ws-1');
    expect(queries[queries.length - 1].sql).toContain('"spaces"."deleted_at" is null');
    await repo.findBySlug('eng', 'ws-1', { includeDeleted: true });
    expect(queries[queries.length - 1].sql).not.toContain('deleted_at');
  });

  it('finds no export settings for a trashed space', async () => {
    await repo.findSettingsWithWorkspace(SPACE_ID, 'ws-1');
    expect(queries[queries.length - 1].sql).toContain('"spaces"."deleted_at" is null');
  });

  it("keeps a trashed space's slug taken", async () => {
    await repo.slugExists('eng', 'ws-1').catch(() => undefined);
    expect(queries[queries.length - 1].sql).not.toContain('deleted_at');
  });
});
