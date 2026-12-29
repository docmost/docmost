import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { JwtType } from '../auth/dto/jwt-payload';
import { PageController } from './page.controller';

describe('PageController.duplicatePage', () => {
  const user = { id: 'copier', workspaceId: 'workspace' } as any;
  const source = {
    id: 'source',
    spaceId: 'source-space',
    workspaceId: user.workspaceId,
  };
  const copy = { id: 'copy', childPageIds: [] };
  const ctx = new ExecutionContextHost(
    [],
    PageController,
    PageController.prototype.duplicatePage,
  );

  function makeController(
    deniedSpace?: string,
    workspaceId = user.workspaceId,
  ) {
    const duplicatePage = jest.fn().mockResolvedValue(copy);
    const controller = new PageController(
      { duplicatePage } as any,
      { findById: async () => ({ ...source, workspaceId }) } as any,
      undefined,
      {
        createForUser: async (_user, spaceId) => ({
          cannot: () => spaceId === deniedSpace,
        }),
      } as any,
      { validateCanView: async () => {} } as any,
      undefined,
      undefined,
      { log: () => {} } as any,
    );
    return { controller, duplicatePage };
  }

  it.each([JwtType.API_KEY, JwtType.OAUTH_ACCESS])(
    'requires write scope for %s copies',
    async (authType) => {
      const guard = new JwtAuthGuard(new Reflector(), {
        isCloud: () => false,
      } as any);
      const authenticate = (scope: string) =>
        guard.handleRequest(
          null,
          {
            user,
            authType,
            [authType === JwtType.API_KEY ? 'apiKey' : 'oauth']: {
              scopes: [scope],
            },
          },
          null,
          ctx,
        );
      expect(() => authenticate('read')).toThrow(ForbiddenException);
      const { controller } = makeController();
      const actor = authenticate('write').user;
      expect(
        await controller.duplicatePage({ pageId: source.id }, actor, false),
      ).toEqual(copy);
    },
  );

  it.each([
    [source.spaceId, undefined],
    [source.spaceId, 'destination'],
    ['destination', 'destination'],
  ])(
    'requires edit access in %s when copying to %s',
    async (denied, spaceId) => {
      const { controller, duplicatePage } = makeController(denied);
      await expect(
        controller.duplicatePage({ pageId: source.id, spaceId }, user, false),
      ).rejects.toThrow(ForbiddenException);
      expect(duplicatePage).not.toHaveBeenCalled();
    },
  );

  it('rejects a source outside the authenticated workspace', async () => {
    const { controller, duplicatePage } = makeController(
      undefined,
      'elsewhere',
    );
    await expect(
      controller.duplicatePage({ pageId: source.id }, user, false),
    ).rejects.toThrow(NotFoundException);
    expect(duplicatePage).not.toHaveBeenCalled();
  });
});
