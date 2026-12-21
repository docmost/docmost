import { ForbiddenException, Injectable } from '@nestjs/common';
import { Page, User, Workspace } from '@docmost/db/types/entity.types';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import type { PermissionQueryOptions } from '@docmost/db/types/kysely.types';
import { LicenseCheckService } from '../../../integrations/environment/license-check.service';
import { Feature } from '../../../common/features';
import {
  canViewPageAnalytics,
  PageAccessResult,
  PageAnalyticsAccess,
} from './page-access.utils';

type PageWithSpace = Page & { space?: { analyticsDisabled?: boolean } };

@Injectable()
export class PageAccessService {
  constructor(
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
    private readonly spaceRepo: SpaceRepo,
    private readonly licenseCheckService: LicenseCheckService,
  ) {}

  /**
   * Validate user can view page, throws ForbiddenException if not.
   * If page has restrictions: page-level permission determines access.
   * If no restrictions: space-level permission determines access.
   */
  async validateCanView(
    page: Pick<Page, 'id' | 'spaceId'>,
    user: User,
    opts?: PermissionQueryOptions,
  ): Promise<void> {
    // TODO: cache by pageId and userId.
    const ability = await this.spaceAbility.createForUser(
      user,
      page.spaceId,
      opts,
    );

    // User must be at least a space member
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }

    const canAccess = await this.pagePermissionRepo.canUserAccessPage(
      user.id,
      page.id,
      opts,
    );
    if (!canAccess) {
      throw new ForbiddenException();
    }
  }

  /**
   * Validate user can view page AND return effective canEdit permission.
   * Combines access check + edit permission in a single query pass.
   */
  async validateCanViewWithPermissions(
    page: Pick<Page, 'id' | 'spaceId'>,
    user: User,
    opts?: PermissionQueryOptions,
  ): Promise<PageAccessResult> {
    const ability = await this.spaceAbility.createForUser(
      user,
      page.spaceId,
      opts,
    );

    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }

    const { hasAnyRestriction, canAccess, canEdit } =
      await this.pagePermissionRepo.canUserEditPage(user.id, page.id, opts);

    if (hasAnyRestriction && !canAccess) {
      throw new ForbiddenException();
    }

    return {
      canEdit: hasAnyRestriction
        ? canEdit
        : ability.can(SpaceCaslAction.Edit, SpaceCaslSubject.Page),
      hasRestriction: hasAnyRestriction,
      isSpaceAdmin: ability.can(
        SpaceCaslAction.Manage,
        SpaceCaslSubject.Settings,
      ),
    };
  }

  /**
   * Validate user can edit page, throws ForbiddenException if not.
   * If page has restrictions: page-level writer permission determines access.
   * If no restrictions: space-level edit permission determines access.
   */
  async validateCanEdit(
    page: Pick<Page, 'id' | 'spaceId'>,
    user: User,
    opts?: PermissionQueryOptions,
  ): Promise<PageAccessResult> {
    const ability = await this.spaceAbility.createForUser(
      user,
      page.spaceId,
      opts,
    );

    // User must be at least a space member
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }

    const { hasAnyRestriction, canEdit } =
      await this.pagePermissionRepo.canUserEditPage(user.id, page.id, opts);

    if (hasAnyRestriction) {
      // Page has restrictions - use page-level permission
      if (!canEdit) {
        throw new ForbiddenException();
      }
    } else {
      // No restrictions - use space-level permission
      if (ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page)) {
        throw new ForbiddenException();
      }
    }

    return {
      canEdit: true,
      hasRestriction: hasAnyRestriction,
      isSpaceAdmin: ability.can(
        SpaceCaslAction.Manage,
        SpaceCaslSubject.Settings,
      ),
    };
  }

  async getPagePermissions(
    page: PageWithSpace,
    user: User,
    workspace: Workspace,
    access: PageAccessResult,
  ) {
    return {
      canEdit: access.canEdit,
      hasRestriction: access.hasRestriction,
      canViewAnalytics: await this.computeCanViewAnalytics(
        page,
        user,
        workspace,
        access,
      ),
    };
  }

  async validateCanViewAnalytics(
    page: Page,
    user: User,
    workspace: Workspace,
  ): Promise<void> {
    const access = await this.validateCanViewWithPermissions(page, user, {
      skipCache: true,
    });
    if (!(await this.computeCanViewAnalytics(page, user, workspace, access))) {
      throw new ForbiddenException();
    }
  }

  /**
   * Validate user can create a root page in the space, throws if not.
   * For non-HTTP callers (Slack, integrations) that skip the controller check.
   */
  async validateCanCreate(spaceId: string, user: User): Promise<void> {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Create, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
  }

  async validateCanComment(
    page: Page,
    user: User,
    workspaceId: string,
  ): Promise<void> {
    try {
      await this.validateCanEdit(page, user);
      return;
    } catch {
      // User cannot edit — check if reader commenting is enabled
    }

    await this.validateCanView(page, user);

    const space = await this.spaceRepo.findById(page.spaceId, workspaceId);
    const settings = space?.settings as Record<string, any> | null;
    if (!settings?.comments?.allowViewerComments) {
      throw new ForbiddenException();
    }
  }

  async validateCanExport(spaceId: string, workspaceId: string): Promise<void> {
    const settings = await this.spaceRepo.findSettingsWithWorkspace(
      spaceId,
      workspaceId,
    );
    if (!settings) {
      throw new ForbiddenException();
    }

    const workspaceSettings = settings.workspaceSettings as Record<
      string,
      any
    > | null;
    if (workspaceSettings?.export?.disabled === true) {
      throw new ForbiddenException('Export is disabled in this workspace');
    }

    const spaceSettings = settings.spaceSettings as Record<string, any> | null;
    if (spaceSettings?.export?.disabled === true) {
      throw new ForbiddenException('Export is disabled in this space');
    }
  }

  private async computeCanViewAnalytics(
    page: PageWithSpace,
    user: User,
    workspace: Workspace,
    { canEdit, isSpaceAdmin }: PageAccessResult,
  ): Promise<boolean> {
    if (page.space?.analyticsDisabled) {
      return false;
    }

    const { analytics } = (workspace.settings ?? {}) as {
      analytics?: PageAnalyticsAccess['settings'];
    };

    const allowed = canViewPageAnalytics({
      canEdit,
      licensed: this.licenseCheckService.hasFeature(
        workspace.licenseKey,
        Feature.ANALYTICS,
        workspace.plan,
      ),
      settings: analytics,
      isSpaceAdmin,
      workspaceRole: user.role,
    });
    if (!allowed || page.space?.analyticsDisabled === false) return allowed;

    // new pages lack space settings
    const settings = await this.spaceRepo.findSettingsWithWorkspace(
      page.spaceId,
      workspace.id,
    );
    return (
      !!settings && settings.spaceSettings?.['analytics']?.['disabled'] !== true
    );
  }
}
