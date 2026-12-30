import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PageController } from './page.controller';
import { UpdatePageDto } from './dto/update-page.dto';

const PAGE_ID = '019a1f00-0000-7000-8000-000000000011';
const SPACE_ID = '019a1f00-0000-7000-8000-000000000012';
const USER_ID = '019a1f00-0000-7000-8000-000000000013';
const WORKSPACE_ID = '019a1f00-0000-7000-8000-000000000014';

describe('PageController update', () => {
  function makeController(page: Record<string, unknown>) {
    const pageService = {
      update: jest.fn(async () => ({ ...page, title: 'Renamed' })),
      getPageProperties: jest.fn().mockResolvedValue({
        properties: [{ name: 'Estimate', value: 0 }],
        permissions: {
          canEdit: false,
          hasRestriction: true,
          isSpaceAdmin: false,
        },
      }),
    };
    const pageRepo = {
      findById: jest.fn(async () => page),
    };
    const pageAccessService = {
      validateCanEdit: jest.fn(async () => ({
        canEdit: true,
        hasRestriction: false,
        isSpaceAdmin: false,
      })),
      getPagePermissions: jest.fn((_user, _workspace, access) => ({
        canEdit: access.canEdit,
        hasRestriction: access.hasRestriction,
        canViewAnalytics: true,
      })),
      validateCanViewWithPermissions: jest.fn(async () => ({
        canEdit: false,
        hasRestriction: true,
        isSpaceAdmin: false,
      })),
    };

    const controller = new PageController(
      pageService as any,
      pageRepo as any,
      {} as any,
      {} as any,
      pageAccessService as any,
      {} as any,
      {} as any,
      {} as any,
    );

    return { controller, pageService, pageAccessService };
  }

  const dto = { pageId: PAGE_ID, title: 'Renamed' } as UpdatePageDto;
  const workspace = { id: WORKSPACE_ID } as any;
  const user = { id: USER_ID, workspaceId: workspace.id } as any;

  it.each(['json', 'markdown', 'html'])(
    'reuses the field reader permission check for %s',
    async (format) => {
      const page = {
        id: PAGE_ID,
        workspaceId: workspace.id,
        spaceId: SPACE_ID,
        content: { type: 'doc', content: [{ type: 'paragraph' }] },
      };
      const { controller, pageService, pageAccessService } =
        makeController(page);
      const result = await controller.getPage(
        { pageId: 'slug', format } as any,
        user,
        workspace,
      );

      expect(
        pageAccessService.validateCanViewWithPermissions,
      ).not.toHaveBeenCalled();
      expect(pageAccessService.getPagePermissions).toHaveBeenCalledWith(
        user,
        workspace,
        { canEdit: false, hasRestriction: true, isSpaceAdmin: false },
      );
      expect(result.permissions).toStrictEqual({
        canEdit: false,
        hasRestriction: true,
        canViewAnalytics: true,
      });
      expect(pageService.getPageProperties).toHaveBeenCalledWith(
        page,
        user,
        workspace,
      );
      expect(result.properties).toEqual([{ name: 'Estimate', value: 0 }]);
    },
  );

  it('keeps import placeholders read-only while preserving analytics access', async () => {
    const { controller, pageService } = makeController({
      id: PAGE_ID,
      workspaceId: workspace.id,
      isImporting: true,
    });
    pageService.getPageProperties.mockResolvedValue({
      permissions: { canEdit: true, hasRestriction: true, isSpaceAdmin: false },
    });

    const result = await controller.getPage(
      { pageId: PAGE_ID, includeSpace: true, includeContent: true },
      user,
      workspace,
    );

    expect(result.permissions).toStrictEqual({
      canEdit: false,
      hasRestriction: true,
      canViewAnalytics: true,
    });
  });

  it('skips the separate panel read and rejects inaccessible pages before reading properties', async () => {
    const page = { id: PAGE_ID, workspaceId: workspace.id };
    const { controller, pageService, pageAccessService } = makeController(page);
    const info = { pageId: PAGE_ID } as any;
    const result = await controller.getPage(
      { ...info, includeProperties: false },
      user,
      workspace,
    );
    expect(result.properties).toBeUndefined();
    expect(result.permissions.canViewAnalytics).toBe(true);
    expect(
      pageAccessService.validateCanViewWithPermissions,
    ).toHaveBeenCalledWith(page, user, { skipCache: true });
    expect(pageService.getPageProperties).not.toHaveBeenCalled();
    pageService.getPageProperties.mockResolvedValue(undefined);
    pageAccessService.validateCanViewWithPermissions.mockRejectedValue(
      new ForbiddenException(),
    );
    await expect(controller.getPage(info, user, workspace)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      controller.getPage(info, user, { id: 'other' } as any),
    ).rejects.toThrow(NotFoundException);
    expect(pageService.getPageProperties).toHaveBeenCalledTimes(1);
  });

  it('updates a page', async () => {
    const page = { id: PAGE_ID, spaceId: SPACE_ID, deletedAt: null };
    const { controller, pageService, pageAccessService } = makeController(page);

    const result = await controller.update(dto, user, workspace);

    expect(pageAccessService.validateCanEdit).toHaveBeenCalledWith(page, user);
    expect(pageService.update).toHaveBeenCalledWith(page, dto, user);
    expect(result).toStrictEqual({
      ...page,
      title: 'Renamed',
      permissions: {
        canEdit: true,
        hasRestriction: false,
        canViewAnalytics: true,
      },
    });
  });

  it('treats a page in trash as not found', async () => {
    const page = { id: PAGE_ID, spaceId: SPACE_ID, deletedAt: new Date() };
    const { controller, pageService } = makeController(page);

    await expect(
      controller.update(dto, user, workspace),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(pageService.update).not.toHaveBeenCalled();
  });
});
