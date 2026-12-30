import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { KYSELY_MODULE_CONNECTION_TOKEN } from 'nestjs-kysely';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { Page, User } from '@docmost/db/types/entity.types';
import { QueueName } from '../../../integrations/queue/constants';
import { CollabHistoryService } from '../../../collaboration/services/collab-history.service';
import { WsService } from '../../../ws/ws.service';
import { PageVerificationInvalidationService } from '../verification/page-verification-invalidation.service';
import { PageService } from './page.service';

describe('PageService', () => {
  let service: PageService;
  const pageRepo = {
    findById: jest.fn(),
    updatePage: jest.fn(),
    insertPage: jest.fn(),
  };
  const history = { enqueuePageHistory: jest.fn() };
  const watchers = { add: jest.fn().mockResolvedValue(undefined) };
  const ws = { emitPageEvent: jest.fn() };
  const verification = {
    invalidateForEdit: jest.fn().mockResolvedValue(null),
    notifyInvalidated: jest.fn(),
  };
  const trx = {};
  const db = { transaction: () => ({ execute: (fn) => fn(trx) }) };
  const writer = { id: 'writer' } as User;
  const stored = {
    id: 'page',
    slugId: 'roadmap001',
    title: 'Roadmap',
    icon: null,
    spaceId: 'space',
    parentPageId: null,
    position: 'a0',
    isBase: false,
    updatedAt: new Date('2026-01-01'),
    lastUpdatedById: 'previous-writer',
    contributorIds: ['previous-writer'],
  } as Page;
  const replacement = {
    pageId: stored.id,
    title: 'Plan',
    content: 'New body',
    operation: 'replace',
    format: 'markdown',
  } as const;
  const invalidation = { pageId: stored.id };

  beforeEach(async () => {
    jest.clearAllMocks();
    pageRepo.findById.mockResolvedValue(stored);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PageService,
        { provide: PageRepo, useValue: pageRepo },
        { provide: CollabHistoryService, useValue: history },
        { provide: WsService, useValue: ws },
        { provide: KYSELY_MODULE_CONNECTION_TOKEN(), useValue: db },
        { provide: getQueueToken(QueueName.GENERAL_QUEUE), useValue: watchers },
        {
          provide: PageVerificationInvalidationService,
          useValue: verification,
        },
      ],
    })
      .useMocker(() => ({}))
      .compile();

    service = module.get<PageService>(PageService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('schedules the first version of a tool-created page', async () => {
    pageRepo.insertPage.mockResolvedValue(stored);
    jest.spyOn(service, 'nextPagePosition').mockResolvedValue('a0');
    await service.create(
      writer.id,
      'workspace',
      { title: stored.title, spaceId: 'space' },
      { editSource: { source: 'docmost_ai' } },
    );
    expect(pageRepo.insertPage.mock.calls[0][0]).toMatchObject({
      creatorId: writer.id,
      pendingHistoryAttributions: [{ userId: writer.id, source: 'docmost_ai' }],
    });
    expect(history.enqueuePageHistory).toHaveBeenCalledWith(stored);
  });

  it('passes only the new tool rename credit to the repository', async () => {
    await service.update(
      stored,
      { pageId: stored.id, title: 'Plan' },
      writer,
      { source: 'mcp', client: 'claude' },
    );
    expect(pageRepo.updatePage.mock.calls[0][0]).toMatchObject({
      pendingHistoryAttributions: [
        { userId: writer.id, source: 'mcp', client: 'claude' },
      ],
      contributorIds: ['previous-writer', writer.id],
    });
    expect(history.enqueuePageHistory).toHaveBeenCalledTimes(1);
  });

  it('sends a rename by a tool to open tabs', async () => {
    const saved = {
      ...stored,
      title: 'Plan',
      updatedAt: new Date('2026-01-02'),
    };
    pageRepo.findById.mockResolvedValueOnce(stored).mockResolvedValue(saved);

    await service.update(stored, { pageId: stored.id, title: 'Plan' }, writer, {
      source: 'mcp',
    });

    expect(ws.emitPageEvent.mock.calls).toEqual([
      [
        'space',
        stored.id,
        {
          operation: 'updateOne',
          spaceId: 'space',
          entity: ['pages'],
          id: stored.id,
          payload: {
            slugId: 'roadmap001',
            title: 'Plan',
            icon: null,
            isBase: false,
            parentPageId: null,
            updatedAt: saved.updatedAt,
          },
        },
      ],
    ]);
  });

  it('adds a page created by a tool to open page trees', async () => {
    pageRepo.insertPage.mockResolvedValue(stored);
    jest.spyOn(service, 'nextPagePosition').mockResolvedValue('a0');

    await service.create(
      writer.id,
      'workspace',
      { title: stored.title, spaceId: 'space' },
      { editSource: { source: 'docmost_ai' } },
    );

    expect(ws.emitPageEvent.mock.calls).toEqual([
      [
        'space',
        stored.id,
        {
          operation: 'addTreeNode',
          spaceId: 'space',
          payload: {
            parentId: null,
            data: expect.objectContaining({
              id: stored.id,
              name: stored.title,
              position: stored.position,
              hasChildren: false,
            }),
          },
        },
      ],
    ]);
  });

  it('leaves changes made in a browser for that browser to send', async () => {
    pageRepo.insertPage.mockResolvedValue(stored);
    jest.spyOn(service, 'nextPagePosition').mockResolvedValue('a0');

    await service.update(stored, { pageId: stored.id, title: 'Plan' }, writer);
    await service.create(writer.id, 'workspace', {
      title: stored.title,
      spaceId: 'space',
    });

    expect(ws.emitPageEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['title history', history.enqueuePageHistory],
    ['verification notification', verification.notifyInvalidated],
  ] as const)(
    'preserves a browser edit made while queuing %s',
    async (_, enqueue) => {
      verification.invalidateForEdit.mockResolvedValueOnce(invalidation);
      let body = 'Old body';
      jest.spyOn(service, 'updatePageContent').mockImplementation(async () => {
        await Promise.resolve();
        body = replacement.content;
      });
      enqueue.mockImplementationOnce(async () => {
        body += ' + browser edit';
      });

      await service.update(stored, replacement, writer);

      expect(body).toBe('New body + browser edit');
    },
  );

  it('keeps the committed title credit and notification when the body fails', async () => {
    verification.invalidateForEdit.mockResolvedValueOnce(invalidation);
    const error = new Error('Body update failed');
    jest.spyOn(service, 'updatePageContent').mockRejectedValueOnce(error);

    await expect(
      service.update(stored, replacement, writer, {
        source: 'mcp',
        client: 'claude',
      }),
    ).rejects.toBe(error);

    expect(pageRepo.updatePage).toHaveBeenCalledWith(
      expect.objectContaining({
        title: replacement.title,
        pendingHistoryAttributions: [
          { userId: writer.id, source: 'mcp', client: 'claude' },
        ],
      }),
      stored.id,
      trx,
    );
    expect(history.enqueuePageHistory).toHaveBeenCalledTimes(1);
    expect(history.enqueuePageHistory).toHaveBeenCalledWith(stored);
    expect(verification.notifyInvalidated).toHaveBeenCalledWith(
      invalidation,
      writer.id,
      'title',
    );
  });

  it('skips the replacement and title jobs if the title transaction fails', async () => {
    const error = new Error('Title update failed');
    verification.invalidateForEdit.mockRejectedValueOnce(error);
    const updateBody = jest.spyOn(service, 'updatePageContent');

    await expect(service.update(stored, replacement, writer)).rejects.toBe(
      error,
    );

    expect(updateBody).not.toHaveBeenCalled();
    expect(history.enqueuePageHistory).not.toHaveBeenCalled();
    expect(verification.notifyInvalidated).not.toHaveBeenCalled();
  });

  it('renames a Base without collecting or scheduling page history', async () => {
    pageRepo.findById.mockResolvedValue({ ...stored, isBase: true });
    await service.update(stored, { pageId: stored.id, title: 'New base' }, writer);

    const change = pageRepo.updatePage.mock.calls[0][0];
    expect(change).toMatchObject({ title: 'New base', lastUpdatedById: writer.id });
    expect(change).not.toHaveProperty('pendingHistoryAttributions');
    expect(history.enqueuePageHistory).not.toHaveBeenCalled();
    expect(watchers.add).toHaveBeenCalledTimes(1);
  });

  it('leaves edit metadata alone when another request already saved the title', async () => {
    const stale = { ...stored, title: 'Earlier title' };
    const result = await service.update(
      stale,
      { pageId: stored.id, title: stored.title },
      writer,
    );

    expect(pageRepo.findById).toHaveBeenCalledWith(stored.id, {
      withLock: true,
      trx,
    });
    expect(pageRepo.updatePage).not.toHaveBeenCalled();
    expect(verification.invalidateForEdit).not.toHaveBeenCalled();
    expect(watchers.add).not.toHaveBeenCalled();
    expect(history.enqueuePageHistory).not.toHaveBeenCalled();
    expect(result).toMatchObject(stored);
  });

  it.each([
    ['Release notes', ' Release  notes '],
    [null, ''],
  ])(
    'preserves edit metadata when the literal title changes from %p to %p',
    async (previous, title) => {
      const page = { ...stored, title: previous };
      pageRepo.findById.mockResolvedValue(page);

      await service.update(page, { pageId: page.id, title }, writer);

      expect(pageRepo.updatePage.mock.calls).toStrictEqual([
        [{ title, updatedAt: undefined }, page.id, trx],
      ]);
      expect(verification.invalidateForEdit).not.toHaveBeenCalled();
      expect(watchers.add).not.toHaveBeenCalled();
      expect(history.enqueuePageHistory).not.toHaveBeenCalled();
    },
  );

  it('credits changing a title back using the latest title and contributors', async () => {
    const stale = { ...stored, title: 'Earlier title', contributorIds: [] };
    await service.update(
      stale,
      { pageId: stored.id, title: stale.title },
      writer,
    );

    expect(pageRepo.updatePage).toHaveBeenCalledWith(
      expect.objectContaining({
        title: stale.title,
        pendingHistoryAttributions: [{ userId: writer.id, source: 'editor' }],
        lastUpdatedById: writer.id,
        contributorIds: ['previous-writer', writer.id],
      }),
      stored.id,
      trx,
    );
    expect(verification.invalidateForEdit).toHaveBeenCalledTimes(1);
    const [verificationInput] = verification.invalidateForEdit.mock.calls[0];
    expect(await verificationInput.loadPreviousState()).toMatchObject(stored);
    expect(watchers.add).toHaveBeenCalledTimes(1);
  });

  it('credits a changed icon submitted alongside the existing title', async () => {
    await service.update(
      stored,
      { pageId: stored.id, title: stored.title, icon: '📌' },
      writer,
    );

    expect(pageRepo.updatePage).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: '📌',
        lastUpdatedById: writer.id,
        contributorIds: ['previous-writer', writer.id],
      }),
      stored.id,
      trx,
    );
    expect(verification.invalidateForEdit).not.toHaveBeenCalled();
  });

  it('leaves credit for a body edit to the body save when the title matches', async () => {
    const updateBody = jest
      .spyOn(service, 'updatePageContent')
      .mockResolvedValue(undefined);
    const content = 'A new paragraph';
    await service.update(
      stored,
      {
        pageId: stored.id,
        title: stored.title,
        content,
        operation: 'append',
        format: 'markdown',
      },
      writer,
    );

    expect(updateBody).toHaveBeenCalledWith(
      stored.id,
      content,
      'append',
      'markdown',
      writer,
    );
    expect(pageRepo.updatePage).not.toHaveBeenCalled();
    expect(verification.invalidateForEdit).not.toHaveBeenCalled();
    expect(history.enqueuePageHistory).not.toHaveBeenCalled();
  });
});
