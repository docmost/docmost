import { ForbiddenException } from '@nestjs/common';
import { AbilityBuilder, createMongoAbility } from '@casl/ability';
import { PageAccessService } from './page-access.service';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';

function makeService(settings: any) {
  const spaceRepo = {
    findSettingsWithWorkspace: jest.fn().mockResolvedValue(settings),
  };
  const service = new PageAccessService(
    {} as any,
    {} as any,
    spaceRepo as any,
    {} as any,
  );

  return { service, spaceRepo };
}

describe('PageAccessService validateCanExport', () => {
  it('allows export when neither level disables it', async () => {
    const { service, spaceRepo } = makeService({
      workspaceSettings: {},
      spaceSettings: null,
    });

    await expect(
      service.validateCanExport('space-1', 'ws-1'),
    ).resolves.toBeUndefined();

    expect(spaceRepo.findSettingsWithWorkspace).toHaveBeenCalledWith(
      'space-1',
      'ws-1',
    );
  });

  it('rejects with the workspace message when the workspace disables export', async () => {
    const { service } = makeService({
      workspaceSettings: { export: { disabled: true } },
      spaceSettings: {},
    });

    const error = await service
      .validateCanExport('space-1', 'ws-1')
      .catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.message).toBe('Export is disabled in this workspace');
  });

  it('prefers the workspace message when both levels disable export', async () => {
    const { service } = makeService({
      workspaceSettings: { export: { disabled: true } },
      spaceSettings: { export: { disabled: true } },
    });

    const error = await service
      .validateCanExport('space-1', 'ws-1')
      .catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.message).toBe('Export is disabled in this workspace');
  });

  it('rejects with the space message when only the space disables export', async () => {
    const { service } = makeService({
      workspaceSettings: {},
      spaceSettings: { export: { disabled: true } },
    });

    const error = await service
      .validateCanExport('space-1', 'ws-1')
      .catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.message).toBe('Export is disabled in this space');
  });

  it('rejects when the space is not in the workspace', async () => {
    const { service } = makeService(undefined);

    await expect(
      service.validateCanExport('space-1', 'ws-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('PageAccessService analytics permission', () => {
  const page = { id: 'page-1', spaceId: 'space-1' } as any;
  const user = { id: 'user-1', role: 'member' } as any;
  const workspace = {
    id: 'ws-1',
    licenseKey: 'key',
    plan: 'business',
    settings: null,
  } as any;

  function makeAnalyticsService({ isSpaceAdmin = false } = {}) {
    const { can, build } = new AbilityBuilder(createMongoAbility);
    can(SpaceCaslAction.Read, SpaceCaslSubject.Page);
    can(SpaceCaslAction.Edit, SpaceCaslSubject.Page);
    if (isSpaceAdmin) {
      can(SpaceCaslAction.Manage, SpaceCaslSubject.Settings);
    }
    const spaceAbility = { createForUser: jest.fn(async () => build()) };
    const pagePermissionRepo = {
      canUserEditPage: jest.fn(async () => ({
        hasAnyRestriction: false,
        canAccess: true,
        canEdit: false,
      })),
    };
    const licenseCheckService = { hasFeature: jest.fn(() => true) };

    return new PageAccessService(
      pagePermissionRepo as any,
      spaceAbility as any,
      {} as any,
      licenseCheckService as any,
    );
  }

  it('validateCanEdit returns canViewAnalytics for an editor', async () => {
    await expect(
      makeAnalyticsService().validateCanEdit(page, user, workspace),
    ).resolves.toEqual({ hasRestriction: false, canViewAnalytics: true });
  });

  it('validateCanViewWithPermissions without a workspace gives no analytics', async () => {
    await expect(
      makeAnalyticsService().validateCanViewWithPermissions(page, user),
    ).resolves.toEqual({
      canEdit: true,
      hasRestriction: false,
      canViewAnalytics: false,
    });
  });

  it('validateCanViewAnalytics refuses an editor when restricted to admins', async () => {
    const restricted = {
      ...workspace,
      settings: { analytics: { restrictToAdmins: true } },
    };

    await expect(
      makeAnalyticsService().validateCanViewAnalytics(page, user, restricted),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      makeAnalyticsService({ isSpaceAdmin: true }).validateCanViewAnalytics(
        page,
        user,
        restricted,
      ),
    ).resolves.toBeUndefined();
  });
});
