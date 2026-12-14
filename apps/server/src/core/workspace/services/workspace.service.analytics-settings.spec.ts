import { ForbiddenException } from '@nestjs/common';
import { WorkspaceService } from './workspace.service';
import { Feature } from '../../../common/features';
import { EventName } from '../../../common/events/event.contants';

const buildService = (features: Set<string>) => {
  const ws = { id: 'ws-1', licenseKey: 'key', plan: 'business' };
  const query = {
    select: () => query,
    where: () => query,
    executeTakeFirst: async () => ws,
  };
  const trx = {};
  const service = Object.create(WorkspaceService.prototype) as any;
  service.db = {
    selectFrom: () => query,
    transaction: () => ({ execute: (cb: any) => cb(trx) }),
  };
  service.licenseCheckService = {
    hasFeature: (_key: string, feature: string) => features.has(feature),
  };
  service.workspaceRepo = {
    findById: jest.fn().mockResolvedValue({ id: 'ws-1', settings: {} }),
    updateAnalyticsSettings: jest.fn().mockResolvedValue(undefined),
    updateWorkspace: jest.fn().mockResolvedValue(undefined),
  };
  service.auditService = { log: jest.fn() };
  service.eventEmitter = { emit: jest.fn() };
  service.environmentService = { isBetaPublicSpaces: () => true };
  return service;
};

describe('WorkspaceService.update analytics settings gate', () => {
  it.each([[{ disableAnalytics: true }], [{ restrictAnalyticsToAdmins: true }]])(
    'refuses %o without the analytics feature',
    async (dto) => {
      const service = buildService(new Set([Feature.SECURITY_SETTINGS]));
      await expect(service.update('ws-1', dto as any)).rejects.toThrow(
        new ForbiddenException('This feature requires a valid license'),
      );
      expect(service.eventEmitter.emit).not.toHaveBeenCalled();
    },
  );
});

describe('WorkspaceService.update analytics settings audit', () => {
  it.each([
    ['disableAnalytics', 'disabled'],
    ['restrictAnalyticsToAdmins', 'restrictToAdmins'],
  ])('saves and audits %s', async (key, prefKey) => {
    const service = buildService(new Set([Feature.ANALYTICS]));
    await service.update('ws-1', { [key]: true } as any);

    expect(service.workspaceRepo.updateAnalyticsSettings).toHaveBeenCalledWith(
      'ws-1',
      prefKey,
      true,
      expect.anything(),
    );
    expect(service.auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: { before: { [key]: false }, after: { [key]: true } },
      }),
    );
    expect(service.workspaceRepo.updateWorkspace).toHaveBeenCalledWith(
      {},
      'ws-1',
      expect.anything(),
    );
    expect(service.eventEmitter.emit).toHaveBeenCalledWith(
      EventName.WORKSPACE_UPDATED,
      { workspaceId: 'ws-1' },
    );
  });

  it('does not announce a rolled back settings change', async () => {
    const service = buildService(new Set([Feature.ANALYTICS]));
    service.db.transaction = () => ({
      execute: async (cb: (trx: object) => Promise<void>) => {
        await cb({});
        throw new Error('commit failed');
      },
    });
    await expect(
      service.update('ws-1', { disableAnalytics: true }),
    ).rejects.toThrow('commit failed');
    expect(service.eventEmitter.emit).not.toHaveBeenCalled();
  });
});
