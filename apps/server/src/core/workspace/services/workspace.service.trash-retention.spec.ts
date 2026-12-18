import { ForbiddenException } from '@nestjs/common';
import { WorkspaceService } from './workspace.service';
import { Feature } from '../../../common/features';

const buildService = (features: Set<string>) => {
  const ws = {
    id: 'ws-1',
    licenseKey: 'key',
    plan: 'business',
    trashRetentionDays: 30,
  };
  const query = {
    select: () => query,
    where: () => query,
    executeTakeFirst: async () => ws,
  };
  const service = Object.create(WorkspaceService.prototype) as any;
  service.db = { selectFrom: () => query };
  service.licenseCheckService = {
    hasFeature: (_key: string, feature: string) => features.has(feature),
  };
  return service as WorkspaceService;
};

describe('WorkspaceService.update trash retention gate', () => {
  it('refuses a trash retention change without the retention feature', async () => {
    const service = buildService(new Set([Feature.SECURITY_SETTINGS]));
    await expect(
      service.update('ws-1', { trashRetentionDays: 90 } as any),
    ).rejects.toThrow(
      new ForbiddenException('This feature requires a valid license'),
    );
  });
});
