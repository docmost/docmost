import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { validate } from 'class-validator';
import { UpdateWorkspaceDto } from '../dto/update-workspace.dto';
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
  service.environmentService = {
    isBetaPublicSpaces: () => true,
    isCloud: () => false,
  };
  return service;
};

describe('page analytics access validation', () => {
  it.each(['everyone', 'editors', 'admins'])(
    'accepts %s',
    async (pageAnalyticsAccess) => {
      const dto = Object.assign(new UpdateWorkspaceDto(), {
        pageAnalyticsAccess,
      });
      expect(await validate(dto)).toHaveLength(0);
    },
  );

  it.each([null, true, 'public'])('rejects %p', async (pageAnalyticsAccess) => {
    const dto = Object.assign(new UpdateWorkspaceDto(), {
      pageAnalyticsAccess,
    });
    expect(await validate(dto)).toContainEqual(
      expect.objectContaining({ property: 'pageAnalyticsAccess' }),
    );
  });
});

describe('analytics retention validation', () => {
  it.each([30, 47, 365, 730])(
    'accepts %i days',
    async (analyticsRetentionDays) => {
      const dto = Object.assign(new UpdateWorkspaceDto(), {
        analyticsRetentionDays,
      });
      expect(await validate(dto)).toHaveLength(0);
    },
  );

  it.each([null, true, 0, 29, 30.5, '90'])(
    'rejects %p',
    async (analyticsRetentionDays) => {
      const dto = Object.assign(new UpdateWorkspaceDto(), {
        analyticsRetentionDays,
      });
      expect(await validate(dto)).toContainEqual(
        expect.objectContaining({ property: 'analyticsRetentionDays' }),
      );
    },
  );
});

describe('WorkspaceService.update analytics settings gate', () => {
  it('allows 12 months on Cloud and rejects longer periods', async () => {
    const service = buildService(new Set([Feature.ANALYTICS]));
    service.environmentService.isCloud = () => true;
    await service.update('ws-1', { analyticsRetentionDays: 365 });
    await expect(
      service.update('ws-1', { analyticsRetentionDays: 366 }),
    ).rejects.toThrow(BadRequestException);
    expect(
      service.workspaceRepo.updateAnalyticsSettings,
    ).not.toHaveBeenCalled();
    expect(service.auditService.log).not.toHaveBeenCalled();
    await service.update('ws-1', { analyticsRetentionDays: 30 });
    expect(service.workspaceRepo.updateAnalyticsSettings).toHaveBeenCalledWith(
      'ws-1',
      'retentionDays',
      30,
      expect.anything(),
    );
  });

  it.each([
    [{ disableAnalytics: true }],
    [{ pageAnalyticsAccess: 'everyone' }],
    [{ analyticsRetentionDays: 90 }],
  ])('refuses %o without the analytics feature', async (dto) => {
    const service = buildService(new Set([Feature.SECURITY_SETTINGS]));
    await expect(service.update('ws-1', dto as any)).rejects.toThrow(
      new ForbiddenException('This feature requires a valid license'),
    );
    expect(service.eventEmitter.emit).not.toHaveBeenCalled();
  });
});

describe('WorkspaceService.update analytics settings audit', () => {
  it.each([
    ['disableAnalytics', 'disabled', false, true],
    ['pageAnalyticsAccess', 'pageAccess', 'editors', 'everyone'],
    ['pageAnalyticsAccess', 'pageAccess', 'editors', 'admins'],
    ['analyticsRetentionDays', 'retentionDays', 365, 45],
    ['analyticsRetentionDays', 'retentionDays', 365, 730],
  ] as const)(
    'saves and audits %s (%s) from %s to %s',
    async (key, prefKey, previous, next) => {
      const service = buildService(new Set([Feature.ANALYTICS]));
      await service.update('ws-1', { [key]: next });

      expect(
        service.workspaceRepo.updateAnalyticsSettings,
      ).toHaveBeenCalledWith('ws-1', prefKey, next, expect.anything());
      expect(service.auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: { before: { [key]: previous }, after: { [key]: next } },
        }),
      );
      expect(service.workspaceRepo.updateWorkspace).not.toHaveBeenCalled();
      expect(service.eventEmitter.emit).toHaveBeenCalledWith(
        EventName.WORKSPACE_UPDATED,
        { workspaceId: 'ws-1' },
      );
    },
  );

  it('audits a return to editors using the saved access level', async () => {
    const service = buildService(new Set([Feature.ANALYTICS]));
    service.workspaceRepo.findById.mockResolvedValueOnce({
      id: 'ws-1',
      settings: { analytics: { pageAccess: 'everyone', disabled: true } },
    });
    await service.update('ws-1', { pageAnalyticsAccess: 'editors' });
    expect(service.auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: {
          before: { pageAnalyticsAccess: 'everyone' },
          after: { pageAnalyticsAccess: 'editors' },
        },
      }),
    );
  });

  it('does not audit or announce the unchanged default', async () => {
    const service = buildService(new Set([Feature.ANALYTICS]));
    await service.update('ws-1', { pageAnalyticsAccess: 'editors' });
    expect(service.auditService.log).not.toHaveBeenCalled();
    expect(service.eventEmitter.emit).not.toHaveBeenCalled();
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
