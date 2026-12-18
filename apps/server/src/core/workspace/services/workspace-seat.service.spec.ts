import { WorkspaceSeatService } from './workspace-seat.service';

function buildService(opts: { limit: number | null; active: number; licenseKey?: string }) {
  const workspaceRepo = {
    findLicenseKeyById: jest.fn().mockResolvedValue('licenseKey' in opts ? opts.licenseKey : 'stored-key'),
    getActiveUserCount: jest.fn().mockResolvedValue(opts.active),
  };
  const licenseCheckService = {
    getHardSeatLimit: jest.fn().mockReturnValue(opts.limit),
    refreshSeatUsage: jest.fn().mockResolvedValue(undefined),
  };
  const service = new WorkspaceSeatService(workspaceRepo as any, licenseCheckService as any);
  return { service, workspaceRepo, licenseCheckService };
}

const ADMIN_MESSAGE =
  'Your Starter license has 5 seats and 5 are in use. Deactivate a member to free a seat.';
const INVITEE_MESSAGE = 'This workspace has no free seats. Contact your workspace admin.';

describe('WorkspaceSeatService', () => {
  it('reads the license key from the workspace row', async () => {
    const { service, workspaceRepo, licenseCheckService } = buildService({ limit: null, active: 0 });
    await service.assertSeatsAvailable('ws_1');
    expect(workspaceRepo.findLicenseKeyById).toHaveBeenCalledWith('ws_1');
    expect(licenseCheckService.getHardSeatLimit).toHaveBeenCalledWith('stored-key');
  });

  it('counts nothing when the license has no hard limit', async () => {
    const { service, workspaceRepo } = buildService({ limit: null, active: 50 });
    await expect(service.assertSeatsAvailable('ws_1')).resolves.toBeUndefined();
    await expect(service.assertSeatForNewMember('ws_1')).resolves.toBeUndefined();
    expect(workspaceRepo.getActiveUserCount).not.toHaveBeenCalled();
  });

  it('allows adding someone while an active member seat is free', async () => {
    const { service } = buildService({ limit: 5, active: 4 });
    await expect(service.assertSeatsAvailable('ws_1')).resolves.toBeUndefined();
    await expect(service.assertSeatForNewMember('ws_1')).resolves.toBeUndefined();
  });

  it('refuses the admin with the seat message when every seat holds an active member', async () => {
    const { service } = buildService({ limit: 5, active: 5 });
    await expect(service.assertSeatsAvailable('ws_1')).rejects.toThrow(ADMIN_MESSAGE);
  });

  it('says "is" when one seat is in use', async () => {
    const { service } = buildService({ limit: 0, active: 1 });
    await expect(service.assertSeatsAvailable('ws_1')).rejects.toThrow(
      'Your Starter license has 0 seats and 1 is in use. Deactivate a member to free a seat.',
    );
  });

  it('refuses a new member when every seat holds an active member', async () => {
    const { service } = buildService({ limit: 5, active: 5 });
    await expect(service.assertSeatForNewMember('ws_1')).rejects.toThrow(INVITEE_MESSAGE);
  });

  it('recounts seat usage for the workspace license key', async () => {
    const { service, licenseCheckService } = buildService({ limit: 5, active: 4 });
    await service.refreshSeatUsage('ws_1');
    expect(licenseCheckService.refreshSeatUsage).toHaveBeenCalledWith('stored-key');
  });

  it('keeps a failed recount from failing the request', async () => {
    const { service, workspaceRepo } = buildService({ limit: 5, active: 4 });
    const err = new Error('connection lost');
    workspaceRepo.findLicenseKeyById.mockRejectedValue(err);
    const logError = jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);

    await expect(service.refreshSeatUsage('ws_1')).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledWith({ err }, 'Failed to recount seats');
  });

  it('skips the recount when the workspace has no license key', async () => {
    const { service, licenseCheckService } = buildService({ limit: 5, active: 4, licenseKey: undefined });
    await service.refreshSeatUsage('ws_1');
    expect(licenseCheckService.refreshSeatUsage).not.toHaveBeenCalled();
  });
});
