import {
  CamelCasePlugin,
  CompiledQuery,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  sql,
} from 'kysely';
import { SearchService } from './search.service';

const childPage = {
  id: 'child',
  slugId: 'child-slug',
  title: 'Public FAQ',
  icon: null,
  parentPageId: 'parent',
};

const ancestorRows = [
  {
    id: 'root',
    slugId: 'root-slug',
    title: 'Board',
    icon: '📁',
    originId: 'child',
  },
  {
    id: 'parent',
    slugId: 'parent-slug',
    title: 'Confidential',
    icon: null,
    originId: 'child',
  },
];

// titleOnly skips the highlight query: the search query comes first, then
// the ancestor query if any
function buildService() {
  const queries: CompiledQuery[] = [];
  const responses = [[{ ...childPage }], ancestorRows];
  const connection = {
    executeQuery: async (compiled: CompiledQuery): Promise<{ rows: any[] }> => {
      queries.push(compiled);
      return { rows: responses[queries.length - 1] ?? [] };
    },
    streamQuery: async function* () {},
  };
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => ({
        init: async () => {},
        acquireConnection: async () => connection,
        beginTransaction: async () => {},
        commitTransaction: async () => {},
        rollbackTransaction: async () => {},
        releaseConnection: async () => {},
        destroy: async () => {},
      }),
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    plugins: [new CamelCasePlugin()],
  });
  const spaceMemberRepo = {
    getUserSpaceIdsQuery: jest.fn(() => db.selectFrom('spaces').select('id')),
  };
  const pageRepo = { withSpace: () => sql`null`.as('space') };
  const pagePermissionRepo = {
    filterAccessiblePageIds: jest.fn().mockResolvedValue(['child']),
    hasRestrictedAncestor: jest.fn().mockResolvedValue(false),
  };
  const shareRepo = {
    findById: jest.fn().mockResolvedValue({
      id: 'share-1',
      pageId: 'child',
      workspaceId: 'ws-1',
      includeSubPages: false,
    }),
  };
  const service = new SearchService(
    db as any,
    pageRepo as any,
    shareRepo as any,
    spaceMemberRepo as any,
    pagePermissionRepo as any,
  );
  return { service, queries };
}

const search = { query: 'faq', titleOnly: true };

describe('SearchService breadcrumbs', () => {
  it('gives member search results their ancestors when asked', async () => {
    const { service, queries } = buildService();

    const { items } = await service.searchPage(
      { ...search, includeBreadcrumbs: true } as any,
      { userId: 'user-1', workspaceId: 'ws-1' },
    );

    expect(queries).toHaveLength(2);
    expect(items[0].breadcrumbs.map((b) => b.id)).toEqual(['root', 'parent']);
  });

  it('skips the ancestor query unless asked', async () => {
    const { service, queries } = buildService();

    const { items } = await service.searchPage(search as any, {
      userId: 'user-1',
      workspaceId: 'ws-1',
    });

    expect(queries).toHaveLength(1);
    expect(items[0].breadcrumbs).toBeUndefined();
  });

  it('leaves unshared ancestors out of share search results', async () => {
    const { service, queries } = buildService();

    const { items } = await service.searchPage(
      { ...search, includeBreadcrumbs: true, shareId: 'share-1' } as any,
      { workspaceId: 'ws-1' },
    );

    expect(items).toHaveLength(1);
    expect(items[0].breadcrumbs).toBeUndefined();
    expect(queries).toHaveLength(1);
  });

  it('leaves ancestors out of public space search results', async () => {
    const { service, queries } = buildService();

    const { items } = await service.searchPage(
      { ...search, includeBreadcrumbs: true } as any,
      { workspaceId: 'ws-1', publicPageIds: ['child'] },
    );

    expect(items).toHaveLength(1);
    expect(items[0].breadcrumbs).toBeUndefined();
    expect(queries).toHaveLength(1);
  });
});
