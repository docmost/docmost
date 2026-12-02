import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { GroupRepo } from './group.repo';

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
  return { repo: new GroupRepo(db as any), queries };
}

describe('GroupRepo member group queries', () => {
  const page = (query?: string) =>
    Object.assign(new PaginationOptions(), { limit: 20, query });

  it('lists a member\'s groups in the workspace with space counts, trashed spaces dropped', async () => {
    const { repo, queries } = buildRepo();
    await repo.getUserGroupsPaginated('user-1', 'ws-1', page());

    const { sql, parameters } = queries[0];
    expect(sql).toContain('"group_users"."user_id" = $');
    expect(sql).toContain('"groups"."workspace_id" = $');
    expect(sql).toContain('from "space_members"');
    expect(sql).toContain('"spaces"."deleted_at" is null');
    expect(sql).not.toContain('"deactivated_at" is null');
    expect(sql).toMatch(/order by .*"name" asc, .*"id" asc/);
    expect(parameters).toEqual(expect.arrayContaining(['user-1', 'ws-1']));
  });

  it('searches member groups by name', async () => {
    const { repo, queries } = buildRepo();
    await repo.getUserGroupsPaginated('user-1', 'ws-1', page('eng'));

    expect(queries[0].parameters).toContain('%eng%');
  });

  it('counts a member\'s groups', async () => {
    const { repo, queries } = buildRepo();
    await repo.countUserGroups('user-1', 'ws-1');

    expect(queries[0].sql).toContain('count(');
  });
});
