import { PageNotificationService } from './page.notification';

describe('PageNotificationService.processPermissionGranted', () => {
  const job = {
    actorId: 'owner',
    pageId: 'page',
    spaceId: 'team',
    workspaceId: 'workspace',
    role: 'reader',
    userIds: ['outside', 'blocked', 'reader'],
  };

  function setup(viewers: string[]) {
    const notifications = {
      create: jest.fn().mockResolvedValue({ id: 'notification' }),
      queueEmail: jest.fn(),
    };
    const members = {
      getUserIdsWithSpaceAccess: jest
        .fn()
        .mockResolvedValue(new Set(['blocked', 'reader'])),
    };
    const permissions = {
      getUserIdsWithPageAccess: jest.fn().mockResolvedValue(viewers),
    };
    const db = {
      selectFrom: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      executeTakeFirst: jest
        .fn()
        .mockResolvedValueOnce({ name: 'Owner' })
        .mockResolvedValueOnce({ title: 'Handbook', slugId: 'handbook' })
        .mockResolvedValueOnce({ slug: 'team' }),
    };
    const service = new PageNotificationService(
      db as any,
      notifications as any,
      null,
      members as any,
      permissions as any,
      null,
      null,
      null,
      null,
    );
    return { service, members, permissions, notifications };
  }

  it('checks both space and inherited access when the job runs', async () => {
    const { service, members, permissions, notifications } = setup(['reader']);

    await service.processPermissionGranted(job, 'https://docs.example.com');

    expect(members.getUserIdsWithSpaceAccess).toHaveBeenCalledWith(
      job.userIds,
      job.spaceId,
    );
    expect(permissions.getUserIdsWithPageAccess).toHaveBeenCalledWith(
      job.pageId,
      ['blocked', 'reader'],
    );
    expect(notifications.create.mock.calls.map(([n]) => n.userId)).toEqual([
      'reader',
    ]);
    expect(notifications.queueEmail.mock.calls.map(([id]) => id)).toEqual([
      'reader',
    ]);
  });

  it('skips both notifications when nobody can open the page', async () => {
    const { service, notifications } = setup([]);

    await service.processPermissionGranted(job, 'https://docs.example.com');

    expect(notifications.create).not.toHaveBeenCalled();
    expect(notifications.queueEmail).not.toHaveBeenCalled();
  });
});
