import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { SpaceService } from './space.service';
import { QueueJob } from 'src/integrations/queue/constants';

const space = {
  id: 'space-1',
  visibility: 'private',
  settings: null,
  creatorId: 'creator-1',
  createdAt: new Date('2026-01-01'),
  workspaceId: 'ws-1',
  name: 'Eng',
  slug: 'eng',
  description: 'd',
  isPersonal: false,
  deletedAt: null,
  archivedAt: null,
} as any;
const user = { id: 'user-1' } as any;

function buildService() {
  const spaceRepo = {
    findById: jest.fn().mockResolvedValue(space),
    updateSpace: jest
      .fn()
      .mockImplementation(async (values) => ({ ...space, ...values })),
    deleteSpace: jest.fn().mockResolvedValue(1),
  };
  const attachmentQueue = { add: jest.fn() };
  const auditService = { log: jest.fn(), logWithContext: jest.fn() };
  const wsService = {
    emitToSpace: jest.fn(),
    removeSpaceBaseSubscribersWithoutAccess: jest.fn(),
  };
  const collabAccessService = { recheckAccess: jest.fn() };
  const service = new SpaceService(
    spaceRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    attachmentQueue as any,
    auditService as any,
    wsService as any,
    {} as any,
    {} as any,
    collabAccessService as any,
    {} as any,
  );
  return {
    service,
    spaceRepo,
    attachmentQueue,
    auditService,
    wsService,
    collabAccessService,
  };
}

describe('SpaceService trash', () => {
  it('trashes without deleting anything', async () => {
    const { service, spaceRepo, attachmentQueue, auditService } =
      buildService();
    await service.trashSpace(space, user);
    expect(spaceRepo.updateSpace).toHaveBeenCalledWith(
      { deletedAt: expect.any(Date), deletedById: 'user-1' },
      'space-1',
      'ws-1',
    );
    expect(spaceRepo.deleteSpace).not.toHaveBeenCalled();
    expect(attachmentQueue.add).not.toHaveBeenCalled();
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'space.trashed',
        resourceId: 'space-1',
        changes: {
          before: { name: 'Eng', slug: 'eng', description: 'd' },
          after: { deletedAt: expect.any(Date) },
        },
      }),
    );
  });

  it('shuts out live clients when trashing', async () => {
    const { service, wsService, collabAccessService } = buildService();
    await service.trashSpace(space, user);
    expect(wsService.emitToSpace).toHaveBeenCalledWith('space-1', {
      operation: 'spaceDeleted',
      spaceId: 'space-1',
    });
    expect(collabAccessService.recheckAccess).toHaveBeenCalledWith({
      spaceIds: ['space-1'],
    });
    expect(
      wsService.removeSpaceBaseSubscribersWithoutAccess,
    ).toHaveBeenCalledWith('space-1');
  });

  it('restores a trashed space and leaves its archive state alone', async () => {
    const { service, spaceRepo, auditService } = buildService();
    spaceRepo.findById.mockResolvedValue({
      ...space,
      deletedAt: new Date(),
      deletedById: 'user-1',
      archivedAt: new Date(),
    });
    await service.restoreSpace('space-1', 'ws-1');
    expect(spaceRepo.findById).toHaveBeenCalledWith('space-1', 'ws-1', {
      includeDeleted: true,
    });
    expect(spaceRepo.updateSpace).toHaveBeenCalledWith(
      { deletedAt: null, deletedById: null },
      'space-1',
      'ws-1',
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'space.restored',
        changes: {
          before: { deletedAt: expect.any(Date), deletedById: 'user-1' },
          after: { name: 'Eng', deletedAt: null },
        },
      }),
    );
  });

  it('treats restoring an active space as a no-op', async () => {
    const { service, spaceRepo, auditService } = buildService();
    spaceRepo.findById.mockResolvedValue(space);
    await expect(service.restoreSpace('space-1', 'ws-1')).resolves.toEqual({
      id: 'space-1',
    });
    expect(spaceRepo.updateSpace).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('turns a personal space clash on restore into a 400', async () => {
    const { service, spaceRepo } = buildService();
    spaceRepo.findById.mockResolvedValue({
      ...space,
      isPersonal: true,
      deletedAt: new Date(),
    });
    spaceRepo.updateSpace.mockRejectedValue(
      Object.assign(new Error('duplicate key'), {
        code: '23505',
        constraint: 'spaces_personal_creator_unique',
      }),
    );
    await expect(service.restoreSpace('space-1', 'ws-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('permanently deletes a trashed space with a full audit snapshot', async () => {
    const { service, spaceRepo, attachmentQueue, auditService, wsService } =
      buildService();
    spaceRepo.findById.mockResolvedValue({
      ...space,
      deletedAt: new Date(),
      deletedById: 'user-1',
    });
    await service.permanentlyDeleteSpace('space-1', 'ws-1');
    expect(spaceRepo.deleteSpace).toHaveBeenCalledWith('space-1', 'ws-1');
    expect(attachmentQueue.add).toHaveBeenCalledWith(
      QueueJob.DELETE_SPACE_ATTACHMENTS,
      expect.objectContaining({ id: 'space-1' }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'space.deleted',
        changes: {
          before: {
            name: 'Eng',
            slug: 'eng',
            description: 'd',
            visibility: 'private',
            isPersonal: false,
            settings: null,
            archivedAt: null,
            deletedAt: expect.any(Date),
            deletedById: 'user-1',
            creatorId: 'creator-1',
            createdAt: new Date('2026-01-01'),
          },
        },
      }),
    );
    expect(wsService.emitToSpace).not.toHaveBeenCalled();
  });

  it('logs a retention purge as the system', async () => {
    const { service, spaceRepo, auditService } = buildService();
    spaceRepo.findById.mockResolvedValue({ ...space, deletedAt: new Date() });
    await service.permanentlyDeleteSpace('space-1', 'ws-1', { bySystem: true });
    expect(auditService.logWithContext).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'space.deleted',
        metadata: { reason: 'trash_retention' },
      }),
      { workspaceId: 'ws-1', actorType: 'system' },
    );
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('leaves a space restored before the purge alone', async () => {
    const { service, spaceRepo, auditService } = buildService();
    spaceRepo.findById.mockResolvedValue(space);
    await service.permanentlyDeleteSpace('space-1', 'ws-1', { bySystem: true });
    expect(spaceRepo.deleteSpace).not.toHaveBeenCalled();
    expect(spaceRepo.updateSpace).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
    expect(auditService.logWithContext).not.toHaveBeenCalled();
  });

  it('shuts out live clients when permanently deleting an active space', async () => {
    const { service, spaceRepo, wsService, collabAccessService } =
      buildService();
    spaceRepo.findById.mockResolvedValue(space);
    await service.permanentlyDeleteSpace('space-1', 'ws-1');
    expect(wsService.emitToSpace).toHaveBeenCalledWith('space-1', {
      operation: 'spaceDeleted',
      spaceId: 'space-1',
    });
    expect(collabAccessService.recheckAccess).toHaveBeenCalledWith({
      spaceIds: ['space-1'],
    });
    expect(spaceRepo.updateSpace).toHaveBeenCalledWith(
      { deletedAt: expect.any(Date) },
      'space-1',
      'ws-1',
    );
    const order = (fn: jest.Mock) => fn.mock.invocationCallOrder[0];
    expect(order(spaceRepo.updateSpace)).toBeLessThan(
      order(wsService.emitToSpace),
    );
    expect(order(collabAccessService.recheckAccess)).toBeLessThan(
      order(spaceRepo.deleteSpace),
    );
    expect(order(wsService.removeSpaceBaseSubscribersWithoutAccess)).toBeLessThan(
      order(spaceRepo.deleteSpace),
    );
  });

  it('uses the resolved id when permanently deleting an active space by slug', async () => {
    const { service, spaceRepo, wsService, collabAccessService } =
      buildService();
    spaceRepo.findById.mockResolvedValue(space);
    await service.permanentlyDeleteSpace('eng', 'ws-1');
    expect(spaceRepo.deleteSpace).toHaveBeenCalledWith('space-1', 'ws-1');
    expect(wsService.emitToSpace).toHaveBeenCalledWith(
      'space-1',
      expect.anything(),
    );
    expect(collabAccessService.recheckAccess).toHaveBeenCalledWith({
      spaceIds: ['space-1'],
    });
  });

  it('leaves a space trashed after the purge cutoff alone', async () => {
    const { service, spaceRepo } = buildService();
    spaceRepo.findById.mockResolvedValue({
      ...space,
      deletedAt: new Date('2026-11-20'),
    });
    await service.permanentlyDeleteSpace('space-1', 'ws-1', {
      bySystem: true,
      trashedBefore: new Date('2026-11-10'),
    });
    expect(spaceRepo.deleteSpace).not.toHaveBeenCalled();
  });

  it('skips the attachment job and audit when another purge deleted the row', async () => {
    const { service, spaceRepo, attachmentQueue, auditService } =
      buildService();
    spaceRepo.findById.mockResolvedValue({ ...space, deletedAt: new Date() });
    spaceRepo.deleteSpace.mockResolvedValue(0);
    await service.permanentlyDeleteSpace('space-1', 'ws-1');
    expect(attachmentQueue.add).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('404s an unknown space on restore and permanent delete', async () => {
    const { service, spaceRepo } = buildService();
    spaceRepo.findById.mockResolvedValue(undefined);
    await expect(service.restoreSpace('nope', 'ws-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.permanentlyDeleteSpace('nope', 'ws-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
