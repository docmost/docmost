import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { UserThrottlerGuard } from '../../integrations/throttle/user-throttler.guard';
import { ALL_NAMED_THROTTLERS_SKIPPED } from '../../integrations/throttle/throttler-names';
import { SearchController } from './search.controller';

describe('SearchController', () => {
  let controller: SearchController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SearchController],
    }).compile();

    controller = module.get<SearchController>(SearchController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

describe('SearchController public-space-search gate', () => {
  function makeController(overrides: any = {}) {
    const searchService = { searchPage: jest.fn().mockResolvedValue([]) };
    const environmentService = {
      getSearchDriver: jest.fn().mockReturnValue('postgres'),
    };
    const publicSpaceService = {
      getPublicSpace: jest
        .fn()
        .mockRejectedValue(new NotFoundException('Space not found')),
      ...overrides.publicSpaceService,
    };
    const pageRepo = {
      getSpacePagesExcludingRestricted: jest
        .fn()
        .mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]),
    };
    const controller = new SearchController(
      searchService as any,
      {} as any,
      environmentService as any,
      publicSpaceService as any,
      pageRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    return { controller, searchService, publicSpaceService, pageRepo };
  }

  const workspace = { id: 'ws1' } as any;

  it('does not read pages or search when the public space gate rejects', async () => {
    const { controller, searchService, pageRepo } = makeController();
    await expect(
      controller.searchPublicSpace(
        { query: 'roadmap', spaceSlug: 'handbook' } as any,
        workspace,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(pageRepo.getSpacePagesExcludingRestricted).not.toHaveBeenCalled();
    expect(searchService.searchPage).not.toHaveBeenCalled();
  });

  it('searches only the unrestricted pages of the gated space, ignoring client filters', async () => {
    const { controller, searchService, publicSpaceService, pageRepo } =
      makeController({
        publicSpaceService: {
          getPublicSpace: jest
            .fn()
            .mockResolvedValue({ space: { id: 's1' }, publicSpace: {} }),
        },
      });
    await controller.searchPublicSpace(
      {
        query: 'roadmap',
        spaceSlug: 'handbook',
        spaceId: 'attacker-space',
        shareId: 'share1',
        creatorId: 'u1',
        labelIds: ['l1'],
        verifiedOnly: true,
      } as any,
      workspace,
    );
    expect(publicSpaceService.getPublicSpace).toHaveBeenCalledWith(
      'handbook',
      workspace,
    );
    expect(pageRepo.getSpacePagesExcludingRestricted).toHaveBeenCalledWith('s1');
    expect(searchService.searchPage).toHaveBeenCalledWith(
      { query: 'roadmap', spaceSlug: 'handbook' },
      { workspaceId: 'ws1', publicPageIds: ['p1', 'p2'] },
    );
  });
});

describe('SearchController share-search gate', () => {
  const OPEN_SPACE_ID = '019a1f00-0000-7000-8000-00000000000a';
  const CLOSED_SPACE_ID = '019a1f00-0000-7000-8000-00000000000b';

  function makeShare(id: string, key: string, spaceId: string) {
    return {
      id,
      key,
      pageId: '019a1f00-0000-7000-8000-000000000021',
      includeSubPages: true,
      searchIndexing: false,
      creatorId: '019a1f00-0000-7000-8000-000000000031',
      spaceId,
      workspaceId: 'ws1',
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-11-01T00:00:00Z'),
      deletedAt: null,
    };
  }

  const shares = [
    makeShare('019a1f00-0000-7000-8000-000000000011', 'openkey', OPEN_SPACE_ID),
    makeShare(
      '019a1f00-0000-7000-8000-000000000012',
      'closedkey',
      CLOSED_SPACE_ID,
    ),
  ];

  function makeController(driver = 'postgres') {
    const searchService = {
      searchPage: jest.fn().mockResolvedValue({ items: [] }),
    };
    const environmentService = {
      getSearchDriver: jest.fn().mockReturnValue(driver),
    };
    const shareService = {
      isSharingAllowed: jest.fn(
        async (workspaceId: string, spaceId: string) =>
          workspaceId === 'ws1' && spaceId === OPEN_SPACE_ID,
      ),
    };
    const shareRepo = {
      findById: jest.fn(async (shareId: string) =>
        shares.find((share) => share.id === shareId || share.key === shareId),
      ),
    };
    const controller = new SearchController(
      searchService as any,
      {} as any,
      environmentService as any,
      {} as any,
      {} as any,
      shareService as any,
      shareRepo as any,
      {} as any,
      {} as any,
    );
    const searchTypesense = jest
      .spyOn(controller, 'searchTypesense')
      .mockResolvedValue({ items: [] });
    return { controller, searchService, searchTypesense };
  }

  const workspace = { id: 'ws1' } as any;

  it.each(['postgres', 'typesense'])(
    'rejects a share whose space has public sharing disabled (%s)',
    async (driver) => {
      const { controller, searchService, searchTypesense } =
        makeController(driver);

      await expect(
        controller.searchShare(
          { query: 'orbital', shareId: 'closedkey' } as any,
          workspace,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(searchService.searchPage).not.toHaveBeenCalled();
      expect(searchTypesense).not.toHaveBeenCalled();
    },
  );

  it('rejects an unknown share', async () => {
    const { controller, searchService } = makeController();

    await expect(
      controller.searchShare(
        { query: 'orbital', shareId: 'missingkey' } as any,
        workspace,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(searchService.searchPage).not.toHaveBeenCalled();
  });

  it('searches a share whose space allows public sharing', async () => {
    const { controller, searchService } = makeController();

    await controller.searchShare(
      { query: 'orbital', shareId: 'openkey', spaceId: OPEN_SPACE_ID } as any,
      workspace,
    );

    expect(searchService.searchPage).toHaveBeenCalledWith(
      { query: 'orbital', shareId: 'openkey' },
      { workspaceId: 'ws1' },
    );
  });
});

describe('SearchController rate limits', () => {
  type Route =
    | 'pageSearch'
    | 'searchSuggestions'
    | 'searchShare'
    | 'searchPublicSpace';
  type Client = { ip?: string; userId?: string };

  let storage: ThrottlerStorageService;
  let guard: UserThrottlerGuard;
  let header: jest.Mock;

  beforeEach(async () => {
    storage = new ThrottlerStorageService();
    header = jest.fn();
    // Every throttler defaults to one request a second, so only the route's own limit allows more.
    guard = new UserThrottlerGuard(
      {
        throttlers: Object.keys(ALL_NAMED_THROTTLERS_SKIPPED).map((name) => ({
          name,
          ttl: 1_000,
          limit: 1,
        })),
      },
      storage,
      new Reflector(),
    );
    await guard.onModuleInit();
  });

  afterEach(() => storage.onApplicationShutdown());

  // Runs the throttler only when the route binds it, as Nest would.
  async function request(route: Route, { ip = '10.0.0.1', userId }: Client) {
    const handler = SearchController.prototype[route];
    const guards = [
      ...(Reflect.getMetadata(GUARDS_METADATA, SearchController) ?? []),
      ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? []),
    ];
    if (!guards.includes(UserThrottlerGuard)) return true;

    const user = userId ? { user: { id: userId } } : undefined;
    const req = { ip, headers: {}, user };
    return guard.canActivate({
      getHandler: () => handler,
      getClass: () => SearchController,
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => ({ header }),
      }),
    } as unknown as ExecutionContext);
  }

  async function hit(route: Route, client: Client, times: number) {
    for (let i = 0; i < times; i++) {
      await request(route, client);
    }
  }

  it('allows 120 in-app searches per user and rejects the next one', async () => {
    await hit('pageSearch', { userId: 'user-a' }, 120);
    await expect(request('pageSearch', { userId: 'user-a' })).rejects.toThrow(
      ThrottlerException,
    );
  });

  it('tracks signed-in users separately when they share an IP', async () => {
    await hit('pageSearch', { userId: 'user-a' }, 120);
    await expect(request('pageSearch', { userId: 'user-b' })).resolves.toBe(
      true,
    );
  });

  it.each(['searchShare', 'searchPublicSpace'] as const)(
    'allows 120 anonymous %s calls per IP and rejects the next one',
    async (route) => {
      await hit(route, { ip: '203.0.113.7' }, 120);
      await expect(request(route, { ip: '203.0.113.7' })).rejects.toThrow(
        ThrottlerException,
      );
      await expect(request(route, { ip: '203.0.113.8' })).resolves.toBe(true);
    },
  );

  it.each([
    ['pageSearch', 120],
    ['searchShare', 120],
    ['searchPublicSpace', 120],
    ['searchSuggestions', 600],
  ] as const)('counts %s over 60 seconds', async (route, limit) => {
    await request(route, {});
    expect(header.mock.calls).toEqual([
      ['X-RateLimit-Limit-search', limit],
      ['X-RateLimit-Remaining-search', limit - 1],
      ['X-RateLimit-Reset-search', 60],
    ]);
  });

  it('allows 600 suggestions per user and rejects the next one', async () => {
    await hit('searchSuggestions', { userId: 'user-a' }, 600);
    await expect(
      request('searchSuggestions', { userId: 'user-a' }),
    ).rejects.toThrow(ThrottlerException);
    await expect(
      request('searchSuggestions', { userId: 'user-b' }),
    ).resolves.toBe(true);
  });
});
