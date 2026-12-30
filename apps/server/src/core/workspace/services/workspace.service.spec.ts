import { WorkspaceService } from './workspace.service';
import { UserRole } from '../../../common/helpers/types/permission';
import { Feature } from '../../../common/features';
import { UpdateWorkspaceDto } from '../dto/update-workspace.dto';
import { DEFAULT_MCP_TOOL_NAMES } from '../mcp-tools.constants';

const workspaceId = 'workspace-1';
const userId = 'user-1';
const authUser = { id: 'admin-1', role: UserRole.ADMIN } as any;

function buildService(mcpTools?: string[]) {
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
    selectFrom: () => ({
      select: () => ({
        where: () => ({ executeTakeFirst: async () => ({ id: workspaceId }) }),
      }),
    }),
  };
  const licenseCheckService = { hasFeature: jest.fn().mockReturnValue(true) };
  const auditService = { log: jest.fn() };
  const workspaceRepo = {
    findById: jest.fn().mockResolvedValue({
      id: workspaceId,
      settings: { ai: { mcpTools } },
    }),
    updateAiSettings: jest.fn(),
    updateWorkspace: jest.fn(),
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
    { isBetaPublicSpaces: () => false } as any,
    {} as any,
    licenseCheckService as any,
    {} as any,
    {} as any,
    repoDeletingByUser() as any,
    repoDeletingByUser() as any,
    db as any,
    { add: jest.fn() } as any,
    {} as any,
    {} as any,
    auditService as any,
    userSessionRepo as any,
    integrationConnectionRepo as any,
    { disconnectUser: jest.fn() } as any,
    { recheckAccess: jest.fn() } as any,
    { refreshSeatUsage: jest.fn() } as any,
    { emit: jest.fn() } as any,
  );

  return {
    service,
    trx,
    integrationConnectionRepo,
    userRepo,
    spaceMemberService,
    workspaceRepo,
    licenseCheckService,
    auditService,
  };
}

describe('WorkspaceService MCP controls', () => {
  function toolChanges(changes: Record<string, boolean>) {
    const dto = new UpdateWorkspaceDto();
    dto.mcpToolChanges = changes;
    return dto;
  }

  it('allows tool changes with just the MCP entitlement', async () => {
    const { service, licenseCheckService, workspaceRepo, trx } = buildService(
      [],
    );
    licenseCheckService.hasFeature.mockImplementation(
      (_, feature) => feature === Feature.MCP,
    );
    await service.update(workspaceId, toolChanges({ get_page: true }));
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      ['get_page'],
      trx,
    );
  });

  it('rejects tool changes without MCP', async () => {
    const { service, licenseCheckService, workspaceRepo } = buildService();
    licenseCheckService.hasFeature.mockReturnValue(false);
    await expect(
      service.update(workspaceId, toolChanges({ get_page: false })),
    ).rejects.toMatchObject({ status: 403 });
    expect(workspaceRepo.updateAiSettings).not.toHaveBeenCalled();
  });

  it('still requires MCP controls to enforce OAuth alongside a tool change', async () => {
    const { service, licenseCheckService, workspaceRepo } = buildService();
    licenseCheckService.hasFeature.mockImplementation(
      (_, feature) => feature === Feature.MCP,
    );
    const dto = toolChanges({ get_page: false });
    dto.enforceMcpOauth = true;
    await expect(service.update(workspaceId, dto)).rejects.toMatchObject({
      status: 403,
    });
    expect(workspaceRepo.updateAiSettings).not.toHaveBeenCalled();
  });

  it('locks the workspace before disabling the last tool and audits the change', async () => {
    const { service, workspaceRepo, auditService, trx } = buildService([
      'get_page',
    ]);
    await service.update(workspaceId, toolChanges({ get_page: false }));
    expect(workspaceRepo.findById).toHaveBeenNthCalledWith(1, workspaceId, {
      trx,
      withLock: true,
    });
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      [],
      trx,
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceId: workspaceId,
        changes: {
          before: { mcpTools: ['get_page'] },
          after: { mcpTools: [] },
        },
      }),
    );
  });

  it('applies the first change to the default selection', async () => {
    const { service, workspaceRepo, trx } = buildService();
    await service.update(workspaceId, toolChanges({ edit_page: false }));
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      DEFAULT_MCP_TOOL_NAMES.filter((name) => name !== 'edit_page'),
      trx,
    );
  });

  it('changes only the named tools alongside other workspace settings', async () => {
    const { service, workspaceRepo, trx } = buildService([
      'get_page',
      'create_page',
    ]);
    const dto = toolChanges({ create_page: false, edit_page: true });
    dto.name = 'New name';
    await service.update(workspaceId, dto);
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      ['get_page', 'edit_page'],
      trx,
    );
    expect(workspaceRepo.updateWorkspace).toHaveBeenCalledWith(
      { name: 'New name' },
      workspaceId,
      trx,
    );
  });

  it('skips saving and auditing changes already applied by another admin', async () => {
    const { service, auditService, workspaceRepo } = buildService([]);
    await service.update(workspaceId, toolChanges({ create_page: false }));
    expect(auditService.log).not.toHaveBeenCalled();
    expect(workspaceRepo.updateAiSettings).not.toHaveBeenCalled();
    expect(workspaceRepo.updateWorkspace).not.toHaveBeenCalled();
  });
});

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
