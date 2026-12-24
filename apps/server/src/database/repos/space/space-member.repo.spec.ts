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
import { SpaceMemberRepo } from './space-member.repo';
import { SpaceRepo } from './space.repo';
import { createCache } from 'cache-manager';
import { SPACE_MEMBER_COUNT_TTL_MS } from '../../../common/helpers/cache-keys';

function buildRepo(cache = createCache()) {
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
  const repo = new SpaceMemberRepo(
    db as any,
    {} as any,
    new SpaceRepo(db as any, {} as any),
    cache,
  );
  return { repo, queries };
}

describe('space display counts', () => {
  it('batches misses, including after eviction, and reuses zero counts', async () => {
    const cache = createCache();
    const { repo } = buildRepo(cache);
    const load = jest
      .spyOn(repo, 'loadMemberCounts')
      .mockResolvedValueOnce([
        { id: 'a', memberCount: 0 },
        { id: 'b', memberCount: 2 },
      ])
      .mockResolvedValueOnce([{ id: 'c', memberCount: 3 }])
      .mockResolvedValueOnce([{ id: 'b', memberCount: 1 }]);

    await repo.getMemberCounts(['a', 'b']);
    expect(load).toHaveBeenCalledWith(['a', 'b']);
    const counts = await repo.getMemberCounts(['b', 'c', 'a']);
    expect(load).toHaveBeenLastCalledWith(['c']);
    expect(counts).toEqual(
      new Map([
        ['a', 0],
        ['b', 2],
        ['c', 3],
      ]),
    );
    await repo.invalidateMemberCounts(['b']);
    expect((await repo.getMemberCounts(['a', 'b'])).get('b')).toBe(1);
    expect(load).toHaveBeenLastCalledWith(['b']);
  });

  it('expires counts and falls back to SQL if the cache fails', async () => {
    jest.useFakeTimers();
    try {
      const cache = createCache();
      const { repo } = buildRepo(cache);
      const load = jest
        .spyOn(repo, 'loadMemberCounts')
        .mockResolvedValue([{ id: 'a', memberCount: 2 }]);
      await repo.getMemberCounts(['a']);
      jest.advanceTimersByTime(SPACE_MEMBER_COUNT_TTL_MS + 1);
      await repo.getMemberCounts(['a']);
      expect(load).toHaveBeenCalledTimes(2);
      jest.spyOn(cache, 'mget').mockRejectedValueOnce(new Error('offline'));
      jest.spyOn(cache, 'mset').mockRejectedValueOnce(new Error('offline'));
      expect((await repo.getMemberCounts(['a'])).get('a')).toBe(2);
      expect(load).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });
});

const countOf = (sql: string, needle: string) => sql.split(needle).length - 1;

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// the parameter bound right after each occurrence of `fragment`
const boundAfter = (query: CompiledQuery, fragment: string) =>
  [...query.sql.matchAll(new RegExp(`${escapeRegExp(fragment)}\\$(\\d+)`, 'g'))].map(
    ([, index]) => query.parameters[Number(index) - 1],
  );

describe('SpaceMemberRepo archived spaces', () => {
  let repo: SpaceMemberRepo;
  let queries: CompiledQuery[];

  beforeEach(() => {
    ({ repo, queries } = buildRepo());
  });

  it('leaves archive state alone by default, because access checks use it', () => {
    const { sql } = repo.getUserSpaceIdsQuery('user-1').compile();
    expect(sql).not.toContain('archived_at');
  });

  it('filters archived spaces in both membership branches when asked', () => {
    const { sql } = repo
      .getUserSpaceIdsQuery('user-1', { excludeArchived: true })
      .compile();
    expect(countOf(sql, '"spaces"."archived_at" is null')).toBe(2);
  });

  it('keeps the space the user is in when asked', () => {
    const { sql, parameters } = repo
      .getUserSpaceIdsQuery('user-1', {
        excludeArchived: true,
        keepArchivedSpaceId: 'space-1',
      })
      .compile();
    expect(
      countOf(sql, '("spaces"."archived_at" is null or "spaces"."id" = $'),
    ).toBe(2);
    expect(parameters).toEqual(['user-1', 'space-1', 'user-1', 'space-1']);
  });

  it('lists only active spaces by default', async () => {
    await repo.getUserSpaces(
      'user-1',
      Object.assign(new PaginationOptions(), { limit: 20 }),
    );
    expect(queries[0].sql).toContain('"archived_at" is null');
    expect(countOf(queries[0].sql, '"archived_at" is null')).toBe(1);
  });

  it('lists only archived spaces when asked', async () => {
    await repo.getUserSpaces(
      'user-1',
      Object.assign(new PaginationOptions(), { limit: 20 }),
      { status: 'archived' },
    );
    expect(queries[0].sql).toContain('"archived_at" is not null');
    expect(queries[0].sql).not.toContain('"archived_at" is null');
  });

  it('lists active and archived spaces together for all', async () => {
    await repo.getUserSpaces(
      'user-1',
      Object.assign(new PaginationOptions(), { limit: 20 }),
      { status: 'all' },
    );
    expect(queries[0].sql).not.toContain('"archived_at" is');
  });
});

describe('SpaceMemberRepo getSharedSpacesPaginated', () => {
  const membershipCheck = '"id" in (select "spaces"."id" from "space_members"';

  const sharedSpacesQuery = async (viewerId: string) => {
    const { repo, queries } = buildRepo();
    await repo.getSharedSpacesPaginated(
      'target-1',
      viewerId,
      'ws-1',
      Object.assign(new PaginationOptions(), { limit: 20 }),
    );
    return queries[0];
  };

  it('keeps active spaces both people belong to, inside the workspace', async () => {
    const query = await sharedSpacesQuery('viewer-1');

    expect(boundAfter(query, 'where "workspace_id" = ')).toEqual(['ws-1']);
    expect(countOf(query.sql, membershipCheck)).toBe(2);
    expect(boundAfter(query, '"user_id" = ')).toEqual([
      'target-1',
      'target-1',
      'viewer-1',
      'viewer-1',
    ]);
    expect(countOf(query.sql, '"spaces"."archived_at" is null')).toBe(4);
  });

  it('selects basic space details without a member count', async () => {
    const query = await sharedSpacesQuery('viewer-1');

    expect(query.sql).toMatch(
      /^select "id", "name", "slug", "logo" from "spaces" where /,
    );
    expect(query.sql).not.toContain('count(');
  });

  it('checks membership once when people view themselves', async () => {
    const query = await sharedSpacesQuery('target-1');

    expect(boundAfter(query, 'where "workspace_id" = ')).toEqual(['ws-1']);
    expect(countOf(query.sql, membershipCheck)).toBe(1);
    expect(boundAfter(query, '"user_id" = ')).toEqual(['target-1', 'target-1']);
  });
});

it('binds the candidate list as an array for direct and group membership', async () => {
  const { repo, queries } = buildRepo();
  const userIds = ['user-1', 'user-2'];

  await repo.getUserIdsWithSpaceAccess(userIds, 'space-1');

  expect(queries[0].parameters.filter(Array.isArray)).toEqual([
    userIds,
    userIds,
  ]);
});

describe('SpaceMemberRepo trashed spaces', () => {
  let repo: SpaceMemberRepo;
  let queries: CompiledQuery[];

  beforeEach(() => {
    ({ repo, queries } = buildRepo());
  });

  it('drops trashed spaces from both membership branches, always', () => {
    const { sql } = repo.getUserSpaceIdsQuery('user-1').compile();
    expect(countOf(sql, '"spaces"."deleted_at" is null')).toBe(2);
  });

  it('finds no role in a trashed space', async () => {
    await repo.getUserSpaceRoles('user-1', 'space-1', { skipCache: true });
    expect(countOf(queries[queries.length - 1].sql, '"spaces"."deleted_at" is null')).toBe(2);
  });

  it('gives nobody access to a trashed space', async () => {
    await repo.getUserIdsWithSpaceAccess(['user-1'], 'space-1');
    expect(queries[queries.length - 1].sql).toContain('"spaces"."deleted_at" is null');
  });
});

describe('SpaceMemberRepo access overview queries', () => {
  const page = (query?: string) =>
    Object.assign(new PaginationOptions(), { limit: 20, query });

  it('pages a member\'s spaces from direct and group access, trashed ones dropped', async () => {
    const { repo, queries } = buildRepo();
    await repo.getUserSpaceAccessPaginated('user-1', 'ws-1', page());

    const { sql, parameters } = queries[0];
    expect(sql).toContain('"spaces"."deleted_at" is null');
    expect(sql).not.toContain('archived_at" is');
    expect(sql).toContain('union');
    expect(sql).toContain('"group_users"."user_id" = $');
    expect(sql).toContain('"is_personal"');
    expect(sql).not.toContain('array_agg');
    expect(sql).toMatch(/order by .*"name" asc, .*"id" asc/);
    expect(parameters.filter((p) => p === 'user-1')).toHaveLength(2);
    expect(parameters).toContain('ws-1');
  });

  it('skips the access lookup when the page is empty', async () => {
    const { repo, queries } = buildRepo();
    const result = await repo.getUserSpaceAccessPaginated(
      'user-1',
      'ws-1',
      page(),
    );

    expect(result.items).toEqual([]);
    expect(queries).toHaveLength(1);
  });

  it('searches member spaces by unaccented name', async () => {
    const { repo, queries } = buildRepo();
    await repo.getUserSpaceAccessPaginated('user-1', 'ws-1', page('eng'));

    expect(queries[0].sql).toContain('f_unaccent(');
    expect(queries[0].parameters).toContain('%eng%');
  });

  it('counts a member\'s spaces inside the workspace', async () => {
    const { repo, queries } = buildRepo();
    await repo.countUserSpaces('user-1', 'ws-1');

    expect(queries[0].sql).toContain('count(');
    expect(queries[0].sql).toContain('"spaces"."workspace_id" = $');
  });

  it('lists a group\'s spaces with its role, trashed ones dropped', async () => {
    const { repo, queries } = buildRepo();
    await repo.getGroupSpacesPaginated('group-1', 'ws-1', page());

    const { sql, parameters } = queries[0];
    expect(sql).toContain('"space_members"."group_id" = $');
    expect(sql).toContain('"spaces"."deleted_at" is null');
    expect(sql).not.toContain('archived_at" is');
    expect(sql).toMatch(/order by .*"name" asc, .*"id" asc/);
    expect(parameters).toEqual(expect.arrayContaining(['group-1', 'ws-1']));
  });

  it('counts a group\'s spaces', async () => {
    const { repo, queries } = buildRepo();
    await repo.countGroupSpaces('group-1', 'ws-1');

    expect(queries[0].sql).toContain('count(');
  });
});
