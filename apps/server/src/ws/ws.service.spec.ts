import { WsService } from './ws.service';

function makeService(accessBySpace: Record<string, string[]>) {
  const spaceMemberRepo = {
    getUserIdsWithSpaceAccess: jest.fn(
      async (_userIds: string[], spaceId: string) =>
        new Set(accessBySpace[spaceId] ?? []),
    ),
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
    {} as any,
    {} as any,
    spaceMemberRepo as any,
    baseRealtime as any,
    {} as any,
    {} as any,
  );
  service.setServer(server as any);

  return { service, server, socketsLeave, baseRealtime, emit };
}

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
