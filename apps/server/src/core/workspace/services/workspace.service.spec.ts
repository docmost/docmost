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
  );

  return {
    service,
    trx,
    integrationConnectionRepo,
    spaceMemberService,
    workspaceRepo,
    licenseCheckService,
    auditService,
  };
}

describe('WorkspaceService MCP controls', () => {
  it('requires the controls entitlement even when disabling every tool', async () => {
    const { service, licenseCheckService, workspaceRepo } = buildService();
    licenseCheckService.hasFeature.mockImplementation(
      (_, feature) => feature !== Feature.MCP_CONTROLS,
    );
    await expect(
      service.update(workspaceId, { mcpTools: [] } as UpdateWorkspaceDto),
    ).rejects.toMatchObject({ status: 403 });
    expect(workspaceRepo.updateAiSettings).not.toHaveBeenCalled();
  });

  it('saves an empty selection and audits the previous and new tools', async () => {
    const { service, workspaceRepo, auditService, trx } = buildService([
      'get_page',
    ]);
    await service.update(workspaceId, { mcpTools: [] } as UpdateWorkspaceDto);
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      [],
      trx,
    );
    expect(workspaceRepo.updateWorkspace).toHaveBeenCalledWith(
      {},
      workspaceId,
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

  it('persists a first selection matching the defaults without auditing unchanged access', async () => {
    const { service, workspaceRepo, auditService, trx } = buildService();
    const mcpTools = [...DEFAULT_MCP_TOOL_NAMES];
    await service.update(workspaceId, { mcpTools } as UpdateWorkspaceDto);
    expect(workspaceRepo.updateAiSettings).toHaveBeenCalledWith(
      workspaceId,
      'mcpTools',
      mcpTools,
      trx,
    );
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('ignores selection order when auditing changes', async () => {
    const { service, auditService, workspaceRepo } = buildService([
      'get_page',
      'create_page',
    ]);
    await service.update(workspaceId, {
      mcpTools: ['create_page', 'get_page'],
    } as UpdateWorkspaceDto);
    expect(auditService.log).not.toHaveBeenCalled();
    expect(workspaceRepo.updateAiSettings).not.toHaveBeenCalled();
    expect(workspaceRepo.updateWorkspace.mock.calls[0][0]).not.toHaveProperty(
      'mcpTools',
    );
  });
});

describe('WorkspaceService user offboarding', () => {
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
