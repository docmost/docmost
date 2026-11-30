import { BadRequestException } from '@nestjs/common';
import { WorkspaceService } from './workspace.service';

const SEAT_LIMIT_MESSAGE =
  'Your Starter license has 5 seats and 5 are in use, including pending invitations. Deactivate a member or revoke an invitation to free a seat.';

const buildService = (assertSeatsAvailable: jest.Mock) => {
  const service = Object.create(WorkspaceService.prototype) as any;
  const userRepo = {
    findById: jest.fn().mockResolvedValue({
      id: 'user_2',
      role: 'member',
      deactivatedAt: new Date(),
      deletedAt: null,
    }),
    updateUser: jest.fn(),
  };
  service.userRepo = userRepo;
  service.workspaceSeatService = { assertSeatsAvailable };
  service.auditService = { log: jest.fn() };
  return { service: service as WorkspaceService, userRepo };
};

const admin = { id: 'user_1', role: 'admin' } as any;

describe('WorkspaceService.activateUser seat limit', () => {
  it('checks for a free seat before reactivating a member', async () => {
    const assertSeatsAvailable = jest.fn().mockResolvedValue(undefined);
    const { service, userRepo } = buildService(assertSeatsAvailable);

    await service.activateUser(admin, 'user_2', 'ws-1');

    expect(assertSeatsAvailable).toHaveBeenCalledWith('ws-1', 1);
    expect(userRepo.updateUser).toHaveBeenCalledWith(
      { deactivatedAt: null },
      'user_2',
      'ws-1',
    );
  });

  it('leaves the member deactivated when no seat is free', async () => {
    const assertSeatsAvailable = jest
      .fn()
      .mockRejectedValue(new BadRequestException(SEAT_LIMIT_MESSAGE));
    const { service, userRepo } = buildService(assertSeatsAvailable);

    await expect(
      service.activateUser(admin, 'user_2', 'ws-1'),
    ).rejects.toThrow(SEAT_LIMIT_MESSAGE);
    expect(userRepo.updateUser).not.toHaveBeenCalled();
  });
});
