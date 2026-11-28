import { ForbiddenException } from '@nestjs/common';
import { SpaceController } from './space.controller';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import WorkspaceAbilityFactory from '../casl/abilities/workspace-ability.factory';
import { SpaceRole } from '../../common/helpers/types/permission';

const owner = { id: 'owner-1', role: 'owner' } as any;
const admin = { id: 'admin-1', role: 'admin' } as any;
const member = { id: 'member-1', role: 'member' } as any;
const workspace = { id: 'ws-1' } as any;

function buildController(roles?: SpaceRole[]) {
  const spaceRepo: Record<string, jest.Mock> = {
    findById: jest.fn().mockResolvedValue({ id: 'space-1' }),
  };
  const spaceService = {
    trashSpace: jest.fn().mockResolvedValue(undefined),
    restoreSpace: jest.fn().mockResolvedValue({ id: 'space-1' }),
    permanentlyDeleteSpace: jest.fn().mockResolvedValue(undefined),
  };
  const spaceMemberRepo = {
    getUserSpaceRoles: jest
      .fn()
      .mockResolvedValue(roles?.map((role) => ({ userId: 'x', role }))),
  };
  const spaceAbility = new SpaceAbilityFactory(spaceMemberRepo as any);
  const controller = new SpaceController(
    spaceService as any,
    {} as any,
    spaceMemberRepo as any,
    spaceAbility,
    new WorkspaceAbilityFactory(),
    spaceRepo as any,
    {} as any,
  );
  return { controller, spaceService, spaceRepo };
}

describe('SpaceController.deleteSpace', () => {
  it('moves the space to the trash for a space admin', async () => {
    const { controller, spaceService } = buildController([SpaceRole.ADMIN]);
    await controller.deleteSpace({ spaceId: 'space-1' }, member, workspace);
    expect(spaceService.trashSpace).toHaveBeenCalledWith(
      { id: 'space-1' },
      member,
    );
    expect(spaceService.permanentlyDeleteSpace).not.toHaveBeenCalled();
  });

  it.each([SpaceRole.WRITER, SpaceRole.READER])(
    'refuses a space %s with 403',
    async (role) => {
      const { controller } = buildController([role]);
      await expect(
        controller.deleteSpace({ spaceId: 'space-1' }, member, workspace),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('permanently deletes for a workspace owner who is not a member', async () => {
    const { controller, spaceService } = buildController(undefined);
    await controller.deleteSpace(
      { spaceId: 'space-1', permanentlyDelete: true },
      owner,
      workspace,
    );
    expect(spaceService.permanentlyDeleteSpace).toHaveBeenCalledWith(
      'space-1',
      'ws-1',
    );
  });

  it.each([admin, member])(
    'refuses permanent delete to %o even as space admin',
    async (user) => {
      const { controller, spaceService } = buildController([SpaceRole.ADMIN]);
      await expect(
        controller.deleteSpace(
          { spaceId: 'space-1', permanentlyDelete: true },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(spaceService.permanentlyDeleteSpace).not.toHaveBeenCalled();
    },
  );
});

describe('SpaceController.restoreSpace', () => {
  it.each([owner, admin])('restores for workspace %o', async (user) => {
    const { controller, spaceService } = buildController(undefined);
    await controller.restoreSpace({ spaceId: 'space-1' }, user, workspace);
    expect(spaceService.restoreSpace).toHaveBeenCalledWith('space-1', 'ws-1');
  });

  it('refuses a workspace member with 403', async () => {
    const { controller } = buildController([SpaceRole.ADMIN]);
    await expect(
      controller.restoreSpace({ spaceId: 'space-1' }, member, workspace),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('SpaceController.getTrashedSpaces', () => {
  it('marks permanent delete as owner-only in the list', async () => {
    const { controller, spaceRepo } = buildController(undefined);
    spaceRepo.getTrashedSpaces = jest
      .fn()
      .mockResolvedValue({ items: [{ id: 'space-1' }], meta: {} });
    expect(
      (await controller.getTrashedSpaces({} as any, admin, workspace)).items[0]
        .permissions,
    ).toEqual({ canRestore: true, canPermanentlyDelete: false });
    expect(
      (await controller.getTrashedSpaces({} as any, owner, workspace)).items[0]
        .permissions,
    ).toEqual({ canRestore: true, canPermanentlyDelete: true });
  });

  it('refuses the trash list to a workspace member with 403', async () => {
    const { controller } = buildController([SpaceRole.ADMIN]);
    await expect(
      controller.getTrashedSpaces({} as any, member, workspace),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
