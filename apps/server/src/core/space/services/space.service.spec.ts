import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { validate } from 'class-validator';
import { Feature } from '../../../common/features';
import { EventName } from '../../../common/events/event.contants';
import { UpdateSpaceDto } from '../dto/update-space.dto';
import { SpaceService } from './space.service';

describe('SpaceService', () => {
  let service: SpaceService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SpaceService],
    })
      .useMocker(() => ({}))
      .compile();

    service = module.get<SpaceService>(SpaceService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('SpaceService updateSpace', () => {
  function setup(disabled = false) {
    const spaceRepo = {
      findById: jest.fn().mockResolvedValue({
        id: 'space-1',
        settings: { export: { disabled: true }, analytics: { disabled } },
      }),
      updateAnalyticsSettings: jest.fn(),
      updateExportSettings: jest.fn(),
      updateSpace: jest.fn().mockResolvedValue({ id: 'space-1' }),
    };
    const workspaceRepo = {
      findById: jest
        .fn()
        .mockResolvedValue({ licenseKey: 'key', plan: 'business' }),
    };
    const hasFeature = jest.fn().mockReturnValue(true);
    const emit = jest.fn();
    const auditService = { log: jest.fn() };
    const db = { transaction: () => ({ execute: (fn: any) => fn({}) }) };
    const service = new SpaceService(
      spaceRepo as any,
      {} as any,
      {} as any,
      workspaceRepo as any,
      { hasFeature } as any,
      db as any,
      {} as any,
      auditService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { emit } as any,
    );
    return { service, spaceRepo, hasFeature, emit, auditService };
  }

  it('ignores a null disableExport', async () => {
    const { service, spaceRepo, auditService } = setup();

    await service.updateSpace(
      { spaceId: 'space-1', disableExport: null } as any,
      'ws-1',
    );

    expect(spaceRepo.updateExportSettings).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it.each([null, 'false', 0])(
    'rejects a non-boolean analytics setting %p',
    async (value) => {
      const dto = Object.assign(new UpdateSpaceDto(), {
        spaceId: '019a1f00-0000-7000-8000-000000000001',
        disableAnalytics: value,
      });
      expect(await validate(dto)).toContainEqual(
        expect.objectContaining({ property: 'disableAnalytics' }),
      );
    },
  );

  it('requires analytics entitlement before updating the space', async () => {
    const { service, hasFeature, spaceRepo, emit } = setup();
    hasFeature.mockReturnValue(false);
    await expect(
      service.updateSpace(
        { spaceId: 'space-1', disableAnalytics: true } as UpdateSpaceDto,
        'ws-1',
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(hasFeature).toHaveBeenCalledWith(
      'key',
      Feature.ANALYTICS,
      'business',
    );
    expect(spaceRepo.updateAnalyticsSettings).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'persists, audits and publishes disableAnalytics=%p',
    async (disableAnalytics) => {
      const { service, spaceRepo, emit, auditService } =
        setup(!disableAnalytics);
      const spaceId = 'space-1';
      await service.updateSpace(
        { spaceId, disableAnalytics } as UpdateSpaceDto,
        'ws-1',
      );
      expect(spaceRepo.updateAnalyticsSettings).toHaveBeenCalledWith(
        spaceId,
        'ws-1',
        disableAnalytics,
        expect.anything(),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          spaceId,
          changes: {
            before: { disableAnalytics: !disableAnalytics },
            after: { disableAnalytics },
          },
        }),
      );
      expect(emit).toHaveBeenCalledWith(EventName.SPACE_UPDATED, {
        spaceId,
        workspaceId: 'ws-1',
      });
    },
  );

  it('avoids unnecessary invalidations and audit entries', async () => {
    const { service, spaceRepo, emit, auditService } = setup(true);
    await service.updateSpace(
      { spaceId: 'space-1', disableAnalytics: true } as UpdateSpaceDto,
      'ws-1',
    );
    expect(spaceRepo.updateAnalyticsSettings).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });
});
