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

describe('PageAccessService comment permissions', () => {
  it('can check current access for both editors and viewers', async () => {
    const { can, build } = new AbilityBuilder(createMongoAbility);
    can(SpaceCaslAction.Read, SpaceCaslSubject.Page);
    const permissions = {
      canUserEditPage: async (_user: string, _page: string, opts?: { skipCache?: boolean }) => ({
        hasAnyRestriction: true,
        canEdit: !opts?.skipCache,
      }),
      canUserAccessPage: async (_user: string, _page: string, opts?: { skipCache?: boolean }) =>
        !opts?.skipCache,
    };
    const service = new PageAccessService(
      permissions as any,
      { createForUser: async () => build() } as any,
      { findById: async () => ({ settings: { comments: { allowViewerComments: true } } }) } as any,
      null,
    );
    const page = { id: 'page', spaceId: 'space' } as any;
    const user = { id: 'user' } as any;
    await expect(service.validateCanComment(page, user, 'ws')).resolves.toBeUndefined();
    await expect(
      service.validateCanComment(page, user, 'ws', { skipCache: true }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('PageAccessService analytics permission', () => {
  const page = {
    id: 'page-1',
    spaceId: 'space-1',
  } as any;
  const user = { id: 'user-1', role: 'member' } as any;
  const workspace = {
    id: 'ws-1',
    licenseKey: 'key',
    plan: 'business',
    settings: null,
  } as any;

  function makeAnalyticsService({
    isSpaceAdmin = false,
    canEditSpacePages = true,
    restricted = false,
    canAccess = true,
  } = {}) {
    const { can, build } = new AbilityBuilder(createMongoAbility);
    can(SpaceCaslAction.Read, SpaceCaslSubject.Page);
    if (canEditSpacePages) can(SpaceCaslAction.Edit, SpaceCaslSubject.Page);
    if (isSpaceAdmin) {
      can(SpaceCaslAction.Manage, SpaceCaslSubject.Settings);
    }
    const spaceAbility = { createForUser: jest.fn(async () => build()) };
    const pagePermissionRepo = {
      canUserEditPage: jest.fn(async () => ({
        hasAnyRestriction: restricted,
        canAccess,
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

  it('hides analytics from space admins when the workspace disables it', async () => {
    const service = makeAnalyticsService({ isSpaceAdmin: true });
    const disabled = {
      ...workspace,
      settings: { analytics: { disabled: true } },
    };
    await expect(
      service.validateCanViewAnalytics(page, user, disabled),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const access = await service.validateCanEdit(page, user);
    expect(service.getPagePermissions(user, disabled, access)).toMatchObject({
      canEdit: true,
      canViewAnalytics: false,
    });
  });

  it('returns analytics access after an edit without exposing the admin flag', async () => {
    const service = makeAnalyticsService();
    const access = await service.validateCanEdit(page, user);
    expect(service.getPagePermissions(user, workspace, access)).toEqual({
      canEdit: true,
      hasRestriction: false,
      canViewAnalytics: true,
    });
  });

  it('uses the space role from the property read for admin-only analytics', () => {
    const service = makeAnalyticsService();
    const admins = {
      ...workspace,
      settings: { analytics: { pageAccess: 'admins' } },
    };
    const access = { canEdit: true, hasRestriction: false, isSpaceAdmin: true };
    expect(service.getPagePermissions(user, admins, access)).toEqual({
      canEdit: true,
      hasRestriction: false,
      canViewAnalytics: true,
    });
    expect(
      service.getPagePermissions(user, admins, {
        ...access,
        isSpaceAdmin: false,
      }),
    ).toMatchObject({ canViewAnalytics: false });
  });

  it.each([
    { canEditSpacePages: false, restricted: false },
    { canEditSpacePages: true, restricted: true },
  ])(
    'allows a viewer only when everyone with page access is selected (%o)',
    async (options) => {
      const service = makeAnalyticsService(options);
      await expect(
        service.validateCanViewAnalytics(page, user, workspace),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const everyone = {
        ...workspace,
        settings: { analytics: { pageAccess: 'everyone' } },
      };
      expect(
        service.getPagePermissions(
          user,
          everyone,
          await service.validateCanViewWithPermissions(page, user),
        ),
      ).toMatchObject({ canEdit: false, canViewAnalytics: true });
      await expect(
        service.validateCanViewAnalytics(page, user, everyone),
      ).resolves.toBeUndefined();
      await expect(service.validateCanEdit(page, user)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    },
  );

  it('still requires access to restricted pages when everyone is selected', async () => {
    const service = makeAnalyticsService({
      restricted: true,
      canAccess: false,
      isSpaceAdmin: true,
    });
    await expect(
      service.validateCanViewAnalytics(page, user, {
        ...workspace,
        settings: { analytics: { pageAccess: 'everyone' } },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('validateCanViewAnalytics refuses an editor when restricted to admins', async () => {
    const restricted = {
      ...workspace,
      settings: { analytics: { pageAccess: 'admins' } },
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
