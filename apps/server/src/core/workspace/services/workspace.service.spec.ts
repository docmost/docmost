import { WorkspaceService } from './workspace.service';
import { UserRole } from '../../../common/helpers/types/permission';

const workspaceId = 'workspace-1';
const userId = 'user-1';
const authUser = { id: 'admin-1', role: UserRole.ADMIN } as any;

function buildService() {
  const trx = {
    deleteFrom: jest.fn((table: string) => ({
      where: jest.fn(() => ({
        execute: jest.fn(),
        returning: (column: string) => ({
          execute: async () => [
            { [column]: table === 'groupUsers' ? 'group' : 'space' },
          ],
        }),
      })),
    })),
  };
  const db = {
    transaction: () => ({ execute: (cb: (t: any) => any) => cb(trx) }),
  };
  const workspaceRepo = {
    findById: jest.fn().mockResolvedValue({ id: workspaceId }),
  };
  const userRepo = {
    findById: jest.fn().mockResolvedValue({
      id: userId,
      role: UserRole.MEMBER,
      email: 'imported@example.com',
      deactivatedAt: null,
      deletedAt: null,
    }),
    updateUser: jest.fn(),
  };
  const repoDeletingByUser = () => ({
    deleteByUserAndWorkspace: jest.fn(),
  });
  const userSessionRepo = { revokeByUserId: jest.fn() };
  const integrationConnectionRepo = { deleteUserConnections: jest.fn() };
  const spaceMemberService = { invalidateMemberCounts: jest.fn() };

  const service = new WorkspaceService(
    workspaceRepo as any,
    {} as any,
    spaceMemberService as any,
    {} as any,
    {} as any,
    userRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    repoDeletingByUser() as any,
    repoDeletingByUser() as any,
    db as any,
    { add: jest.fn() } as any,
    {} as any,
    {} as any,
    { log: jest.fn() } as any,
    userSessionRepo as any,
    integrationConnectionRepo as any,
    { disconnectUser: jest.fn() } as any,
    { recheckAccess: jest.fn() } as any,
    { refreshSeatUsage: jest.fn() } as any,
  );

  return {
    service,
    trx,
    integrationConnectionRepo,
    userRepo,
    spaceMemberService,
  };
}

describe('WorkspaceService user offboarding', () => {
  it.each([true, false])(
    'preserves the mailbox only for imported deletions (preserveEmail=%s)',
    async (preserveEmail) => {
      const { service, userRepo, trx } = buildService();
      await service.deleteUser(authUser, userId, workspaceId, {
        preserveEmail,
      });
      expect(userRepo.updateUser).toHaveBeenCalledWith(
        expect.objectContaining({
          email: preserveEmail
            ? 'imported@example.com'
            : expect.stringMatching(/@deleted\.docmost\.com$/),
          deletedAt: expect.any(Date),
        }),
        userId,
        workspaceId,
        trx,
      );
    },
  );
  it('deletes personal integration connections on deactivation', async () => {
    const { service, trx, integrationConnectionRepo } = buildService();

    await service.deactivateUser(authUser, userId, workspaceId);

    expect(integrationConnectionRepo.deleteUserConnections).toHaveBeenCalledWith(
      userId,
      trx,
    );
  });

  it('deletes personal integration connections on deletion', async () => {
    const { service, trx, integrationConnectionRepo, spaceMemberService } =
      buildService();

    await service.deleteUser(authUser, userId, workspaceId);
    expect(spaceMemberService.invalidateMemberCounts).toHaveBeenCalledWith(
      ['space'],
      ['group'],
    );

    expect(integrationConnectionRepo.deleteUserConnections).toHaveBeenCalledWith(
      userId,
      trx,
    );
  });
});
