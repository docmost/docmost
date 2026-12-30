import { ForbiddenException } from '@nestjs/common';
import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { EventName } from '../../../common/events/event.contants';
import { PageService } from './page.service';

const SPACE_ID = '019a1f00-0000-7000-8000-000000000001';
const MOVED_ID = '019a1f00-0000-7000-8000-000000000002';
const OLD_PARENT_ID = '019a1f00-0000-7000-8000-000000000003';
const NEW_PARENT_ID = '019a1f00-0000-7000-8000-000000000004';
const MOVED_SLUG = 'movedSlug1';
const NEW_PARENT_SLUG = 'parentSlug';
const POSITION = 'a0abc';

const movedPage = {
  id: MOVED_ID,
  slugId: MOVED_SLUG,
  spaceId: SPACE_ID,
  parentPageId: OLD_PARENT_ID,
  deletedAt: null,
};

const newParent = {
  id: NEW_PARENT_ID,
  slugId: NEW_PARENT_SLUG,
  spaceId: SPACE_ID,
  parentPageId: null,
  deletedAt: null,
};

describe('PageService movePage', () => {
  const trx = {};

  function makeService() {
    const pageRepo = {
      lockPageHierarchySpaces: jest.fn(async () => undefined),
      findById: jest.fn(async (pageId: string) =>
        [movedPage, newParent].find(
          (page) => page.id === pageId || page.slugId === pageId,
        ),
      ),
      isPageDescendant: jest.fn(async () => false),
      updatePage: jest.fn(async () => undefined),
    };
    const pagePermissionRepo = {
      hasRestrictedPagesInSpace: jest.fn(async () => true),
    };
    const db = {
      transaction: () => ({
        execute: (callback: (t: unknown) => Promise<unknown>) => callback(trx),
      }),
    };
    const wsService = {
      notifyAccessChanged: jest.fn(),
      removeBaseSubscribersWithoutAccess: jest.fn(async () => undefined),
      emitPageEvent: jest.fn(async () => undefined),
    };
    const collabAccessService = {
      recheckAccess: jest.fn(async () => undefined),
    };

    const service = new PageService(
      pageRepo as any,
      pagePermissionRepo as any,
      {} as any,
      db as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      wsService as any,
      collabAccessService as any,
      {} as any,
      {} as any,
      {} as any,
      { enqueuePageHistory: jest.fn() } as any,
      {} as any,
      undefined,
    );

    return { service, pageRepo, wsService, collabAccessService };
  }

  it('resolves slugs when moving under a new parent', async () => {
    const { service, pageRepo } = makeService();

    const result = await service.movePage(
      {
        pageId: MOVED_SLUG,
        parentPageId: NEW_PARENT_SLUG,
        position: POSITION,
      },
      movedPage as any,
    );

    expect(pageRepo.isPageDescendant).toHaveBeenCalledWith(
      MOVED_ID,
      NEW_PARENT_ID,
      trx,
    );
    expect(result.updatedAt).toBeInstanceOf(Date);
    expect(pageRepo.updatePage).toHaveBeenCalledWith(
      {
        position: POSITION,
        parentPageId: NEW_PARENT_ID,
        updatedAt: result.updatedAt,
      },
      MOVED_ID,
      trx,
    );
  });

  it('rechecks access by page id after a slug page moves to the root', async () => {
    const { service, wsService, collabAccessService } = makeService();

    await service.movePage(
      { pageId: MOVED_SLUG, parentPageId: null, position: POSITION },
      movedPage as any,
    );

    expect(collabAccessService.recheckAccess).toHaveBeenCalledWith({
      pageIds: [MOVED_ID],
    });
    expect(wsService.notifyAccessChanged).toHaveBeenCalledWith([], [SPACE_ID]);
    expect(wsService.removeBaseSubscribersWithoutAccess).toHaveBeenCalledWith([
      MOVED_ID,
    ]);
  });

  it('sends only a move by a tool to open tabs', async () => {
    const { service, pageRepo, wsService } = makeService();
    const dto = {
      pageId: MOVED_ID,
      parentPageId: NEW_PARENT_ID,
      position: POSITION,
    };

    await service.movePage(dto, movedPage as any);
    expect(wsService.emitPageEvent).not.toHaveBeenCalled();

    const saved = {
      ...movedPage,
      title: 'Roadmap',
      parentPageId: NEW_PARENT_ID,
      position: POSITION,
      hasChildren: true,
    };
    pageRepo.findById.mockImplementation(async (id: string, opts?: any) => {
      if (id === NEW_PARENT_ID) return newParent;
      return opts?.trx ? movedPage : saved;
    });
    await service.movePage(dto, movedPage as any, { source: 'mcp' });

    expect(wsService.emitPageEvent.mock.calls).toEqual([
      [
        SPACE_ID,
        MOVED_ID,
        {
          operation: 'moveTreeNode',
          spaceId: SPACE_ID,
          payload: {
            id: MOVED_ID,
            parentId: NEW_PARENT_ID,
            oldParentId: OLD_PARENT_ID,
            position: POSITION,
            pageData: expect.objectContaining({
              title: 'Roadmap',
              hasChildren: true,
            }),
          },
        },
      ],
    ]);
  });
});

describe('PageService movePageToSpace', () => {
  const WORKSPACE_ID = '019a1f00-0000-7000-8000-000000000010';
  const USER_ID = '019a1f00-0000-7000-8000-000000000011';
  const SOURCE_SPACE_ID = '019a1f00-0000-7000-8000-000000000012';
  const OPEN_SPACE_ID = '019a1f00-0000-7000-8000-000000000013';
  const CLOSED_SPACE_ID = '019a1f00-0000-7000-8000-000000000014';
  const ROOT_ID = '019a1f00-0000-7000-8000-000000000015';
  const CHILD_ID = '019a1f00-0000-7000-8000-000000000016';
  const SHARE_ID = '019a1f00-0000-7000-8000-000000000017';
  const TRASHED_ID = '019a1f00-0000-7000-8000-000000000018';
  const PARENT_ID = '019a1f00-0000-7000-8000-000000000019';

  const rootPage = {
    id: ROOT_ID,
    slugId: 'rootSlug01',
    title: 'Roadmap',
    spaceId: SOURCE_SPACE_ID,
    workspaceId: WORKSPACE_ID,
    parentPageId: null,
    deletedAt: null,
  };

  const childPage = {
    id: CHILD_ID,
    slugId: 'childSlug1',
    title: 'Milestones',
    spaceId: SOURCE_SPACE_ID,
    workspaceId: WORKSPACE_ID,
    parentPageId: ROOT_ID,
    deletedAt: null,
  };

  // answers the shares delete with the root page's share, the trashed pages lookup with trashedPageIds, everything else with no rows
  function makeService({
    trashedPageIds = [] as string[],
    accessiblePageIds = [ROOT_ID, CHILD_ID],
  } = {}) {
    const queries: CompiledQuery[] = [];
    const driver = new DummyDriver();
    driver.acquireConnection = async () =>
      ({
        executeQuery: async (query: CompiledQuery) => {
          if (query.sql.startsWith('delete from "shares"')) {
            return {
              rows: [
                { id: SHARE_ID, page_id: ROOT_ID, space_id: SOURCE_SPACE_ID },
              ],
            };
          }
          if (query.sql.startsWith('with recursive "trashed_pages"')) {
            return { rows: trashedPageIds.map((id) => ({ id })) };
          }
          return { rows: [] };
        },
        streamQuery: async function* () {},
      }) as any;
    const db = new Kysely<any>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => driver,
        createIntrospector: (kysely) => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      plugins: [new CamelCasePlugin()],
      log: (event) => {
        if (event.level === 'query') queries.push(event.query);
      },
    });

    const pageRepo = {
      lockPageHierarchySpaces: jest.fn(async () => undefined),
      findById: jest.fn(async (..._args: any[]) => rootPage),
      getPageAndDescendants: jest.fn(async () => [rootPage, childPage]),
      nextPagePosition: jest.fn(async () => POSITION),
      updatePage: jest.fn(async () => undefined),
      updatePages: jest.fn(async () => undefined),
    };
    const pagePermissionRepo = {
      filterAccessiblePageIds: jest.fn(async () => accessiblePageIds),
      preserveRestrictionsOnDetach: jest.fn(async () => undefined),
    };
    const sent: any[] = [];
    const wsService = {
      invalidateSpaceRestrictionCache: jest.fn(async () => undefined),
      removeBaseSubscribersWithoutAccess: jest.fn(async () => undefined),
      emitToSpace: (spaceId: string, event: any) =>
        sent.push({ to: spaceId, event }),
      emitPageEvent: async (spaceId: string, pageId: string, event: any) =>
        sent.push({ to: spaceId, viewersOf: pageId, event }),
    };
    const aiQueue = { add: jest.fn(async () => undefined) };
    const eventEmitter = { emit: jest.fn() };
    const shareService = {
      isSharingAllowed: jest.fn(
        async (workspaceId: string, spaceId: string) =>
          workspaceId === WORKSPACE_ID &&
          [SOURCE_SPACE_ID, OPEN_SPACE_ID].includes(spaceId),
      ),
    };

    const service = new PageService(
      pageRepo as any,
      pagePermissionRepo as any,
      { updateAttachmentsByPageId: jest.fn(async () => undefined) } as any,
      db as any,
      {} as any,
      {} as any,
      aiQueue as any,
      {} as any,
      eventEmitter as any,
      {} as any,
      { movePageWatchersToSpace: jest.fn(async () => undefined) } as any,
      {} as any,
      {} as any,
      wsService as any,
      { recheckAccess: jest.fn(async () => undefined) } as any,
      shareService as any,
      {} as any,
      {} as any,
      { enqueuePageHistory: jest.fn() } as any,
      {} as any,
      undefined,
    );

    const sharesQueries = () =>
      queries.filter((query) =>
        /^(update|delete from) "shares"/.test(query.sql),
      );

    const homeClearQueries = () =>
      queries.filter((query) =>
        /^update "spaces" set "home_page_id" = .+ where "home_page_id" in \(/.test(
          query.sql,
        ),
      );

    const pageUpdateQueries = () =>
      queries.filter((query) => /^update "pages" set/.test(query.sql));

    const pageAccessQueries = () =>
      queries.filter((query) => /^update "page_access" set/.test(query.sql));

    return {
      service,
      sharesQueries,
      homeClearQueries,
      pageUpdateQueries,
      pageAccessQueries,
      pageRepo,
      aiQueue,
      eventEmitter,
      sent,
    };
  }

  it('refuses to move a page the user cannot open', async () => {
    const { service, pageRepo } = makeService({ accessiblePageIds: [] });

    await expect(
      service.movePageToSpace(rootPage as any, OPEN_SPACE_ID, USER_ID),
    ).rejects.toThrow(ForbiddenException);

    expect(pageRepo.updatePage).not.toHaveBeenCalled();
  });

  it('deletes the shares of moved pages when the target space has public sharing disabled', async () => {
    const { service, sharesQueries } = makeService();

    const result = await service.movePageToSpace(
      rootPage as any,
      CLOSED_SPACE_ID,
      USER_ID,
    );

    expect(sharesQueries()).toEqual([
      expect.objectContaining({
        sql: expect.stringMatching(
          /^delete from "shares" where "page_id" in \(\$1, \$2\)/,
        ),
        parameters: [ROOT_ID, CHILD_ID],
      }),
    ]);
    expect(result.deletedShares).toEqual([
      { id: SHARE_ID, pageId: ROOT_ID, spaceId: SOURCE_SPACE_ID },
    ]);
  });

  it('moves allowed shares and emits the IDs of the moved pages', async () => {
    const { service, sharesQueries, eventEmitter } = makeService();

    const result = await service.movePageToSpace(
      rootPage as any,
      OPEN_SPACE_ID,
      USER_ID,
    );

    expect(sharesQueries()).toEqual([
      expect.objectContaining({
        sql: expect.stringMatching(
          /^update "shares" set "space_id" = \$1 where "page_id" in \(\$2, \$3\)/,
        ),
        parameters: [OPEN_SPACE_ID, ROOT_ID, CHILD_ID],
      }),
    ]);
    expect(result.deletedShares).toEqual([]);
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventName.PAGE_MOVED_TO_SPACE,
      {
        workspaceId: WORKSPACE_ID,
        pageIds: [ROOT_ID, CHILD_ID],
        spaceId: OPEN_SPACE_ID,
      },
    );
  });

  it('clears the space home when its page moves to another space', async () => {
    const { service, homeClearQueries } = makeService();

    await service.movePageToSpace(rootPage as any, OPEN_SPACE_ID, USER_ID);

    expect(homeClearQueries()).toHaveLength(1);
    expect(homeClearQueries()[0].parameters[0]).toBeNull();
    expect(homeClearQueries()[0].parameters).toEqual(
      expect.arrayContaining([ROOT_ID, CHILD_ID]),
    );
  });

  it('moves trashed sub-pages and their restrictions with the root, keeping their parents', async () => {
    const {
      service,
      pageUpdateQueries,
      pageAccessQueries,
      pageRepo,
      aiQueue,
      eventEmitter,
    } = makeService({ trashedPageIds: [TRASHED_ID] });

    const result = await service.movePageToSpace(
      rootPage as any,
      OPEN_SPACE_ID,
      USER_ID,
    );

    expect(result.childPageIds).toEqual([CHILD_ID]);
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventName.PAGE_MOVED_TO_SPACE,
      expect.objectContaining({ pageIds: [ROOT_ID, CHILD_ID, TRASHED_ID] }),
    );

    expect(pageUpdateQueries()).toEqual([
      expect.objectContaining({
        sql: expect.stringMatching(
          /^update "pages" set "space_id" = \$1 where "id" in \(\$2\)/,
        ),
        parameters: [OPEN_SPACE_ID, TRASHED_ID],
      }),
    ]);
    expect(pageAccessQueries()).toEqual([
      expect.objectContaining({
        parameters: [OPEN_SPACE_ID, ROOT_ID, CHILD_ID, TRASHED_ID],
      }),
    ]);
    expect(pageRepo.updatePages).toHaveBeenCalledWith(
      { spaceId: OPEN_SPACE_ID },
      [CHILD_ID],
      expect.anything(),
    );
    expect(aiQueue.add).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pageIds: [ROOT_ID, CHILD_ID] }),
      expect.anything(),
    );
  });

  it('sends a move to open tabs of both spaces', async () => {
    const { service, pageRepo, sent } = makeService({
      accessiblePageIds: [ROOT_ID],
    });
    jest.spyOn(service, 'nextPagePosition').mockResolvedValue('a5');
    const moved = { ...rootPage, spaceId: OPEN_SPACE_ID, hasChildren: true };
    const leftBehind = { ...childPage, parentPageId: null };
    pageRepo.findById.mockImplementation(async (id: string, opts?: any) => {
      if (opts?.trx) return rootPage;
      return (id === ROOT_ID ? moved : leftBehind) as any;
    });

    await service.movePageToSpace(
      { ...rootPage, parentPageId: PARENT_ID } as any,
      OPEN_SPACE_ID,
      USER_ID,
    );

    expect(sent).toEqual([
      {
        to: SOURCE_SPACE_ID,
        event: {
          operation: 'deleteTreeNode',
          spaceId: SOURCE_SPACE_ID,
          payload: { node: { id: ROOT_ID, parentPageId: PARENT_ID } },
        },
      },
      {
        to: OPEN_SPACE_ID,
        viewersOf: ROOT_ID,
        event: {
          operation: 'addTreeNode',
          spaceId: OPEN_SPACE_ID,
          payload: {
            parentId: null,
            data: expect.objectContaining({
              name: rootPage.title,
              hasChildren: true,
            }),
          },
        },
      },
      {
        to: SOURCE_SPACE_ID,
        viewersOf: CHILD_ID,
        event: {
          operation: 'addTreeNode',
          spaceId: SOURCE_SPACE_ID,
          payload: {
            parentId: null,
            data: expect.objectContaining({ name: childPage.title }),
          },
        },
      },
    ]);
  });
});
