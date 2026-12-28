import { validate } from 'class-validator';
import { UpdateSpaceDto } from '../dto/update-space.dto';
import { SpaceService } from './space.service';
import { CollabAccessService } from '../../../collaboration/services/collab-access.service';
import { COLLAB_ACCESS_RECHECK_CHANNEL } from '../../../collaboration/constants';

describe('SpaceService trashSpace', () => {
  it('rechecks open documents and invalidates reports for the whole space', async () => {
    const space = { id: 'space-1', workspaceId: 'workspace-1' };
    const publish = jest.fn().mockResolvedValue(1);
    const ws = {
      emitToSpace: jest.fn(),
      notifyAccessChanged: jest.fn(),
      removeSpaceBaseSubscribersWithoutAccess: jest.fn(),
    };
    const collab = new CollabAccessService(
      { getOrThrow: () => ({ publish }) } as any,
      ws as any,
    );
    const service = new SpaceService(
      { updateSpace: jest.fn().mockResolvedValue(space) } as any,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { log: jest.fn() } as any,
      ws as any,
      undefined,
      undefined,
      collab,
    );
    await service.trashSpace(space as any, { id: 'owner' } as any);
    expect(publish).toHaveBeenCalledWith(
      COLLAB_ACCESS_RECHECK_CHANNEL,
      JSON.stringify({ spaceIds: [space.id] }),
    );
    expect(ws.notifyAccessChanged).toHaveBeenCalledWith([], [space.id]);
  });
});

describe('SpaceService updateSpace', () => {
  it.each([true, false])(
    'strips disableAnalytics=%p and nested settings from space updates',
    async (disableAnalytics) => {
      const spaceId = '019a1f00-0000-7000-8000-000000000001';
      const dto = Object.assign(new UpdateSpaceDto(), {
        spaceId,
        disableExport: true,
        disableAnalytics,
        settings: { analytics: { disabled: disableAnalytics } },
      });

      expect(await validate(dto, { whitelist: true })).toEqual([]);
      expect(dto).toEqual({ spaceId, disableExport: true });
    },
  );

  it('ignores a null disableExport', async () => {
    const spaceRepo = {
      findById: jest.fn().mockResolvedValue({
        id: 'space-1',
        settings: { export: { disabled: true } },
      }),
      updateExportSettings: jest.fn(),
      updateSpace: jest.fn().mockResolvedValue({ id: 'space-1' }),
    };
    const auditService = { log: jest.fn() };
    const db = { transaction: () => ({ execute: (fn: any) => fn({}) }) };
    const service = new SpaceService(
      spaceRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      db as any,
      {} as any,
      auditService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await service.updateSpace(
      { spaceId: 'space-1', disableExport: null } as any,
      'ws-1',
    );

    expect(spaceRepo.updateExportSettings).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });
});
