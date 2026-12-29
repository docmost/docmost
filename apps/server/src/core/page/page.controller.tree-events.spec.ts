import { ExecutionContext } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AUDIT_SERVICE } from '../../integrations/audit/audit.service';
import { JwtType } from '../auth/dto/jwt-payload';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import { PageAccessService } from './page-access/page-access.service';
import { PageController } from './page.controller';
import { PageService } from './services/page.service';

const SPACE_ID = '019a1f00-0000-7000-8000-000000000001';
const PAGE_ID = '019a1f00-0000-7000-8000-000000000002';
const PARENT_ID = '019a1f00-0000-7000-8000-000000000003';

const page = {
  id: PAGE_ID,
  slugId: 'roadmap001',
  title: 'Roadmap',
  icon: 'R',
  position: 'a1',
  spaceId: SPACE_ID,
  workspaceId: 'workspace',
  parentPageId: PARENT_ID,
  isBase: false,
  updatedAt: '2026-01-02T00:00:00.000Z',
  coverPhoto: 'preset:sky',
  coverPosition: null,
  coverAttribution: null,
};

describe('PageController open tabs', () => {
  let app: NestFastifyApplication;
  let authType: JwtType;
  let sent: any[];
  let deletedAt: string;
  const movePage = jest.fn(async (..._args: any[]) => ({}));

  beforeAll(async () => {
    const pageService = Object.assign(Object.create(PageService.prototype), {
      wsService: {
        emitPageEvent: (to: string, viewersOf: string, event: any) =>
          sent.push({ to, viewersOf, event }),
        emitToSpace: (to: string, event: any) => sent.push({ to, event }),
      },
      create: async () => page,
      update: async () => page,
      duplicatePage: async () => ({
        ...page,
        hasChildren: true,
        childPageIds: [],
      }),
      removePage: async () => undefined,
      forceDelete: async () => undefined,
      movePage,
    });
    const module = await Test.createTestingModule({
      controllers: [PageController],
      providers: [
        { provide: PageService, useValue: pageService },
        {
          provide: PageRepo,
          useValue: {
            findById: async (_id: string, opts?: any) => ({
              ...page,
              deletedAt,
              ...(opts?.includeHasChildren && { hasChildren: true }),
            }),
            restorePage: async () => {
              deletedAt = null;
            },
          },
        },
        {
          provide: SpaceAbilityFactory,
          useValue: { createForUser: async () => ({ cannot: () => false }) },
        },
        {
          provide: PageAccessService,
          useValue: {
            validateCanEdit: async () => ({}),
            validateCanView: async () => undefined,
            validateCanViewWithPermissions: async () => ({}),
            getPagePermissions: () => ({}),
          },
        },
        { provide: AUDIT_SERVICE, useValue: { log: () => undefined } },
      ],
    })
      .useMocker(() => ({}))
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            user: { id: 'user', workspaceId: 'workspace' },
            workspace: { id: 'workspace' },
            authType,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
  });

  afterAll(() => app.close());

  async function post(
    route: string,
    body: object,
    as: JwtType,
    inTrash = route === 'restore',
  ) {
    authType = as;
    sent = [];
    deletedAt = inTrash ? page.updatedAt : null;
    const response = await app.inject({
      method: 'POST',
      url: `/pages/${route}`,
      payload: { pageId: PAGE_ID, ...body },
    });
    expect(response.statusCode).toBe(200);
    return sent;
  }

  const added = (extra: object = {}, hasChildren = false) => ({
    to: SPACE_ID,
    viewersOf: PAGE_ID,
    event: {
      operation: 'addTreeNode',
      spaceId: SPACE_ID,
      payload: {
        parentId: PARENT_ID,
        data: expect.objectContaining({
          id: PAGE_ID,
          name: 'Roadmap',
          position: 'a1',
          hasChildren,
        }),
        ...extra,
      },
    },
  });
  const updated = (fields: object) => ({
    to: SPACE_ID,
    viewersOf: PAGE_ID,
    event: {
      operation: 'updateOne',
      spaceId: SPACE_ID,
      entity: ['pages'],
      id: PAGE_ID,
      payload: expect.objectContaining({
        slugId: 'roadmap001',
        parentPageId: PARENT_ID,
        updatedAt: page.updatedAt,
        ...fields,
      }),
    },
  });
  // reaches people who could not open the page, so nothing but ids
  const removed = {
    to: SPACE_ID,
    event: {
      operation: 'deleteTreeNode',
      spaceId: SPACE_ID,
      payload: { node: { id: PAGE_ID, parentPageId: PARENT_ID } },
    },
  };

  const changes: [string, string, object, object][] = [
    ['a new page', 'create', { spaceId: SPACE_ID }, added()],
    ['a rename', 'update', { title: 'Roadmap' }, updated({ title: 'Roadmap' })],
    ['a new icon', 'update', { icon: 'R' }, updated({ icon: 'R' })],
    [
      'a new cover',
      'update',
      { coverPhoto: 'preset:sky' },
      updated({
        coverPhoto: 'preset:sky',
        coverPosition: null,
        coverAttribution: null,
      }),
    ],
    ['a trashed page', 'delete', {}, removed],
    ['a deleted page', 'delete', { permanentlyDelete: true }, removed],
    ['a restored page', 'restore', {}, added({ restored: true }, true)],
    ['a copy', 'duplicate', {}, added({}, true)],
  ];

  it.each(changes)(
    'shows %s made through the API',
    async (_change, route, body, event) => {
      expect(await post(route, body, JwtType.API_KEY)).toEqual([event]);
      expect(await post(route, body, JwtType.OAUTH_ACCESS)).toEqual([event]);
    },
  );

  it.each(changes)(
    'leaves %s made in a browser for that browser to send',
    async (_change, route, body) => {
      expect(await post(route, body, JwtType.ACCESS)).toEqual([]);
    },
  );

  it.each([JwtType.API_KEY, JwtType.OAUTH_ACCESS, JwtType.ACCESS])(
    'shows a copy to a space made with %s',
    async (as) => {
      expect(await post('duplicate', { spaceId: SPACE_ID }, as)).toEqual([
        added({}, true),
      ]);
    },
  );

  it('asks for a move to be shown only when it came through the API', async () => {
    await post('move', { position: 'a1' }, JwtType.API_KEY);
    await post('move', { position: 'a1' }, JwtType.OAUTH_ACCESS);
    await post('move', { position: 'a1' }, JwtType.ACCESS);

    expect(movePage.mock.calls.map(([, , emitEvent]) => emitEvent)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('keeps the title out of an update that did not change it', async () => {
    const [{ event }] = await post('update', { icon: 'R' }, JwtType.API_KEY);

    expect(event.payload).not.toHaveProperty('title');
  });

  it('sends nothing for a restore of a page that is not in the trash', async () => {
    expect(await post('restore', {}, JwtType.API_KEY, false)).toEqual([]);
  });

  it('sends nothing for an edit of the content alone', async () => {
    const body = { content: 'New', operation: 'append', format: 'markdown' };

    expect(await post('update', body, JwtType.API_KEY)).toEqual([]);
  });
});
