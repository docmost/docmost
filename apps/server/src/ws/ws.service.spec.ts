import type { Page } from '@docmost/db/types/entity.types';
import { WsTreeService } from './ws-tree.service';
import { WsService } from './ws.service';

function makeService(accessBySpace: Record<string, string[]>) {
  const spaceMemberRepo = {
    getUserIdsWithSpaceAccess: jest.fn(
      async (_userIds: string[], spaceId: string) =>
        new Set(accessBySpace[spaceId] ?? []),
    ),
  };
  const pagePermissionRepo = {
    getUserIdsWithPageAccess: jest.fn(),
  };
  const baseRealtime = {
    removeUsersFromSpaceBases: jest.fn(async () => undefined),
  };
  const socketsLeave = jest.fn();
  const emit = jest.fn();
  const server = {
    in: jest.fn(() => ({ socketsLeave })),
    to: jest.fn(() => ({ emit })),
  };

  const service = new WsService(
    pagePermissionRepo as any,
    {} as any,
    spaceMemberRepo as any,
    baseRealtime as any,
    {} as any,
    {} as any,
    {} as any,
  );
  service.setServer(server as any);

  return {
    service,
    server,
    socketsLeave,
    baseRealtime,
    emit,
    spaceMemberRepo,
    pagePermissionRepo,
  };
}

describe('WsTreeService.notifyPermissionGranted', () => {
  const page = {
    id: 'page',
    title: 'Handbook',
    spaceId: 'team',
    parentPageId: 'parent',
  } as Page;

  it('sends the tree update only to space members with access through the parent', async () => {
    const { service, server, emit, spaceMemberRepo, pagePermissionRepo } =
      makeService({ team: ['reader', 'blocked'] });
    pagePermissionRepo.getUserIdsWithPageAccess.mockResolvedValue(['reader']);
    const candidates = ['reader', 'blocked', 'outside'];

    await new WsTreeService(service).notifyPermissionGranted(page, candidates);

    expect(spaceMemberRepo.getUserIdsWithSpaceAccess).toHaveBeenCalledWith(
      candidates,
      page.spaceId,
    );
    expect(pagePermissionRepo.getUserIdsWithPageAccess).toHaveBeenCalledWith(
      page.id,
      ['reader', 'blocked'],
    );
    expect(server.to.mock.calls).toEqual([[['user-reader']]]);
    expect(emit).toHaveBeenCalledWith(
      'message',
      expect.objectContaining({
        operation: 'addTreeNode',
        payload: expect.objectContaining({
          data: expect.objectContaining({ id: page.id, title: page.title }),
        }),
      }),
    );
  });

  it('skips the page lookup when no recipients belong to the space', async () => {
    const { service, server, pagePermissionRepo } = makeService({});

    await new WsTreeService(service).notifyPermissionGranted(page, ['outside']);

    expect(pagePermissionRepo.getUserIdsWithPageAccess).not.toHaveBeenCalled();
    expect(server.to).not.toHaveBeenCalled();
  });

  it('skips delivery when the parent excludes every recipient', async () => {
    const { service, server, pagePermissionRepo } = makeService({
      team: ['blocked'],
    });
    pagePermissionRepo.getUserIdsWithPageAccess.mockResolvedValue([]);

    await new WsTreeService(service).notifyPermissionGranted(page, ['blocked']);

    expect(server.to).not.toHaveBeenCalled();
  });
});

it('rechecks only the affected user and space rooms', () => {
  const { service, server, emit } = makeService({});
  service.notifyAccessChanged([], []);
  service.notifyAccessChanged(['1'], ['2', '3']);
  expect(server.to.mock.calls).toEqual([[['user-1', 'space-2', 'space-3']]]);
  expect(emit.mock.calls).toEqual([
    ['message', { operation: 'accessChanged' }],
  ]);
});

describe('WsService.removeUsersWithoutSpaceAccess', () => {
  it('removes users who lost access from the space room and its bases', async () => {
    const { service, server, socketsLeave, baseRealtime } = makeService({
      space_1: ['user_2'],
    });

    await service.removeUsersWithoutSpaceAccess(
      ['user_1', 'user_2'],
      ['space_1'],
    );

    expect(server.in).toHaveBeenCalledTimes(1);
    expect(server.in).toHaveBeenCalledWith(['user-user_1']);
    expect(socketsLeave).toHaveBeenCalledWith('space-space_1');
    expect(baseRealtime.removeUsersFromSpaceBases).toHaveBeenCalledWith(
      ['user_1'],
      'space_1',
    );
  });

  it('refreshes each revoked user once across spaces and excludes unaffected users', async () => {
    const { service, server, emit } = makeService({
      a: ['retained'],
      b: ['retained', 'second'],
    });
    await service.removeUsersWithoutSpaceAccess(
      ['revoked', 'second', 'retained'],
      ['a', 'b'],
    );
    expect(server.to.mock.calls).toEqual([[['user-revoked', 'user-second']]]);
    expect(emit.mock.calls).toEqual([['notification', { refresh: true }]]);
  });

  it('refreshes former group members on page-only loss and tolerates a socket failure', async () => {
    const { service, emit } = makeService({});
    emit.mockImplementation(() => {
      throw new Error('disconnected');
    });
    await expect(
      service.removeUsersWithoutSpaceAccess(['member'], [], {
        lostPageGrants: true,
      }),
    ).resolves.toBeUndefined();
    expect(emit).toHaveBeenCalledWith('notification', { refresh: true });
  });

  it('keeps users in spaces they can still access', async () => {
    const { service, server, socketsLeave, baseRealtime } = makeService({
      space_1: ['user_1'],
    });

    await service.removeUsersWithoutSpaceAccess(
      ['user_1'],
      ['space_1', 'space_2'],
    );

    expect(server.in).toHaveBeenCalledTimes(1);
    expect(socketsLeave).toHaveBeenCalledWith('space-space_2');
    expect(baseRealtime.removeUsersFromSpaceBases).toHaveBeenCalledTimes(1);
    expect(baseRealtime.removeUsersFromSpaceBases).toHaveBeenCalledWith(
      ['user_1'],
      'space_2',
    );
  });
});

describe('WsService.handleTreeEvent', () => {
  const PAGE_ID = '01940000-0000-7000-8000-000000000001';
  const PARENT_ID = '01940000-0000-7000-8000-000000000002';
  const OLD_PARENT_ID = '01940000-0000-7000-8000-000000000003';
  const updatedAt = new Date('2026-12-01T10:00:00Z');
  const savedPage = {
    id: PAGE_ID,
    slugId: 'roadmap001',
    title: 'Roadmap',
    icon: null,
    coverPhoto: 'https://example.com/cover.jpg',
    coverPosition: 40,
    coverAttribution: null,
    position: 'a1',
    parentPageId: PARENT_ID,
    creatorId: 'writer',
    lastUpdatedById: 'writer',
    spaceId: 'team',
    workspaceId: 'workspace',
    isLocked: false,
    isBase: false,
    createdAt: updatedAt,
    updatedAt,
    deletedAt: null,
    contributorIds: ['writer'],
  };
  const open = { hasAnyRestriction: false, canAccess: true, canEdit: true };
  const restricted = { ...open, hasAnyRestriction: true };

  function makeRelay({
    page = {},
    access = open,
    cachedAccess = access,
    restrictedSpace = access.hasAnyRestriction,
    role = 'writer',
    viewers = [],
  }: {
    page?: Record<string, unknown>;
    access?: typeof open;
    cachedAccess?: typeof open;
    restrictedSpace?: boolean;
    role?: string;
    viewers?: string[];
  } = {}) {
    const row = { ...savedPage, ...page };
    const received: Record<string, unknown[]> = {};
    const sockets = ['writer', 'reader', 'guest'].map((userId) => ({
      id: `socket-${userId}`,
      data: { userId },
      emit: (_name: string, data: unknown) => {
        (received[userId] ??= []).push(data);
      },
    }));
    const client = {
      ...sockets[0],
      rooms: new Set(['space-team']),
      broadcast: {
        to: () => ({
          emit: (name: string, data: unknown) =>
            sockets.slice(1).forEach((socket) => socket.emit(name, data)),
        }),
      },
    };
    const pageRepo = {
      findById: jest.fn(
        async (
          id: string,
          opts?: { includeHasUnrestrictedChildren?: boolean },
        ) => {
          if (id !== row.id && id !== row.slugId) return undefined;
          return opts?.includeHasUnrestrictedChildren
            ? { ...row, hasChildren: true }
            : row;
        },
      ),
    };
    const pagePermissionRepo = {
      hasRestrictedPagesInSpace: async () => restrictedSpace,
      canUserEditPage: jest.fn(
        async (user: string, _page: string, opts?: { skipCache?: boolean }) => {
          const result = opts?.skipCache ? access : cachedAccess;
          return { ...result, canEdit: result.canEdit && user === 'writer' };
        },
      ),
      getUserIdsWithPageAccess: async (_page: string, userIds: string[]) =>
        userIds.filter((id) => viewers.includes(id)),
    };
    const service = new WsService(
      pagePermissionRepo as any,
      { get: async () => undefined, set: async () => undefined } as any,
      { getUserSpaceRoles: async () => [{ role }] } as any,
      {} as any,
      {} as any,
      {} as any,
      pageRepo as any,
    );
    service.setServer({
      in: () => ({ fetchSockets: async () => sockets }),
    } as any);

    return {
      received,
      pageRepo,
      pagePermissionRepo,
      send: (event: unknown) => service.handleTreeEvent(client as any, event),
    };
  }

  const update = {
    operation: 'updateOne',
    spaceId: 'team',
    entity: ['pages'],
    id: PAGE_ID,
    payload: { title: 'Draft' },
  };
  const savedUpdate = { ...update, payload: { title: 'Roadmap' } };
  const remove = {
    operation: 'deleteTreeNode',
    spaceId: 'team',
    payload: { node: { id: PAGE_ID } },
  };
  const savedNode = {
    id: PAGE_ID,
    slugId: 'roadmap001',
    name: 'Roadmap',
    icon: null,
    position: 'a1',
    updatedAt,
    hasChildren: true,
    spaceId: 'team',
    parentPageId: PARENT_ID,
    isBase: false,
    children: [],
  };

  it('sends an update with the saved values of the changed fields', async () => {
    const { send, received } = makeRelay();

    await send({
      operation: 'updateOne',
      spaceId: 'team',
      entity: ['drafts'],
      id: PAGE_ID,
      payload: { title: 'Draft', icon: null, draft: true },
    });

    const event = {
      operation: 'updateOne',
      spaceId: 'team',
      entity: ['pages'],
      id: PAGE_ID,
      payload: { title: 'Roadmap', icon: null },
    };
    expect(received).toEqual({ reader: [event], guest: [event] });
  });

  it('sends the saved value of every field an update can carry', async () => {
    const { send, received } = makeRelay();
    const payload = {
      slugId: 'roadmap001',
      title: 'Roadmap',
      icon: null,
      isBase: false,
      parentPageId: PARENT_ID,
      updatedAt,
      coverPhoto: 'https://example.com/cover.jpg',
      coverPosition: 40,
      coverAttribution: null,
    };

    await send({
      ...update,
      payload: Object.fromEntries(
        Object.keys(payload).map((field) => [field, 'draft']),
      ),
    });

    expect(received.reader).toEqual([{ ...update, payload }]);
  });

  it('sends an added page as saved', async () => {
    const { send, received } = makeRelay();

    await send({
      operation: 'addTreeNode',
      spaceId: 'team',
      payload: {
        parentId: null,
        index: 2,
        data: { id: PAGE_ID, name: 'Draft', children: [{ id: PARENT_ID }] },
        restored: true,
      },
    });

    expect(received.reader).toEqual([
      {
        operation: 'addTreeNode',
        spaceId: 'team',
        payload: {
          parentId: PARENT_ID,
          index: 2,
          data: savedNode,
          restored: true,
        },
      },
    ]);
  });

  it('sends a moved page with its saved place', async () => {
    const { send, received } = makeRelay();

    await send({
      operation: 'moveTreeNode',
      spaceId: 'team',
      payload: {
        id: PAGE_ID,
        parentId: null,
        oldParentId: OLD_PARENT_ID,
        index: 1,
        position: 'z9',
        pageData: { id: PARENT_ID, title: 'Draft', hasChildren: false },
      },
    });

    expect(received.reader).toEqual([
      {
        operation: 'moveTreeNode',
        spaceId: 'team',
        payload: {
          id: PAGE_ID,
          parentId: PARENT_ID,
          oldParentId: OLD_PARENT_ID,
          index: 1,
          position: 'a1',
          pageData: {
            id: PAGE_ID,
            slugId: 'roadmap001',
            title: 'Roadmap',
            icon: null,
            position: 'a1',
            updatedAt,
            hasChildren: true,
            spaceId: 'team',
            parentPageId: PARENT_ID,
            isBase: false,
          },
        },
      },
    ]);
  });

  it('places a moved page first when the event has no usable place', async () => {
    const { send, received } = makeRelay();

    await send({
      operation: 'moveTreeNode',
      spaceId: 'team',
      payload: { id: PAGE_ID, oldParentId: 'root', index: 1.5 },
    });

    expect(received.reader).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ oldParentId: null, index: 0 }),
      }),
    ]);
  });

  it('sends a deleted page without its subpages', async () => {
    const { send, received } = makeRelay({ page: { deletedAt: updatedAt } });

    await send({
      operation: 'deleteTreeNode',
      spaceId: 'team',
      payload: {
        node: { id: PAGE_ID, children: [{ id: OLD_PARENT_ID, name: 'Notes' }] },
      },
    });

    expect(received.reader).toEqual([
      {
        operation: 'deleteTreeNode',
        spaceId: 'team',
        payload: { node: { ...savedNode, hasChildren: false } },
      },
    ]);
  });

  it('sends a root refresh with only the space', async () => {
    const { send, received } = makeRelay();

    await send({
      operation: 'refetchRootTreeNodeEvent',
      spaceId: 'team',
      draft: true,
    });

    expect(received.reader).toEqual([
      { operation: 'refetchRootTreeNodeEvent', spaceId: 'team' },
    ]);
  });

  it.each([
    ['a page from another space', update, { page: { spaceId: 'sales' } }],
    ['an update of a deleted page', update, { page: { deletedAt: updatedAt } }],
    ['the removal of a page that still exists', remove, {}],
    ['an unknown page', { ...update, id: OLD_PARENT_ID }, {}],
    ['a page named by its slug', { ...update, id: 'roadmap001' }, {}],
    [
      'a page the sender cannot edit',
      update,
      { access: { ...restricted, canEdit: false }, viewers: ['reader'] },
    ],
    ['a change by a space reader', update, { role: 'reader' }],
  ])('skips %s', async (_name, event, state) => {
    const { send, received } = makeRelay(state);

    await send(event);

    expect(received).toEqual({});
  });

  it('sends a change by a space admin', async () => {
    const { send, received } = makeRelay({ role: 'admin' });

    await send(update);

    expect(received).toEqual({ reader: [savedUpdate], guest: [savedUpdate] });
  });

  it('sends an open page to everyone in a space with restricted pages', async () => {
    const { send, received } = makeRelay({ restrictedSpace: true });

    await send(update);

    expect(received).toEqual({ reader: [savedUpdate], guest: [savedUpdate] });
  });

  it('sends a restricted page to people with access', async () => {
    const { send, received } = makeRelay({
      access: restricted,
      viewers: ['writer', 'reader'],
    });

    await send(update);

    expect(received).toEqual({ reader: [savedUpdate] });
  });

  it('respects a restriction added since the last save', async () => {
    const { send, received } = makeRelay({
      cachedAccess: open,
      access: restricted,
      viewers: ['writer', 'reader'],
    });

    await send(update);

    expect(received).toEqual({ reader: [savedUpdate] });
  });

  it('loads only the page for an update in a space without restricted pages', async () => {
    const { send, pageRepo, pagePermissionRepo } = makeRelay();

    await send(update);

    expect(pageRepo.findById.mock.calls).toEqual([
      [PAGE_ID, { includeHasUnrestrictedChildren: false }],
    ]);
    expect(pagePermissionRepo.canUserEditPage).not.toHaveBeenCalled();
  });
});
