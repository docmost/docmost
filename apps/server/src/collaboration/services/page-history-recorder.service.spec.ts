import { PageHistoryRecorderService } from './page-history-recorder.service';
import { QueueJob } from '../../integrations/queue/constants';
import { WORKER_METADATA } from '@nestjs/bullmq/dist/bull.constants';
import { HistoryProcessor } from '../processors/history.processor';
import * as comparison from '../content-comparison.util';
import type { Page, PageHistory } from '@docmost/db/types/entity.types';
import type { Job } from 'bullmq';

const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
const textDoc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

describe('PageHistoryRecorderService', () => {
  let historyRepo: any;
  let pageRepo: any;
  const trx = {};
  let watcherService: any;
  let notificationQueue: any;
  let generalQueue: any;
  let service: PageHistoryRecorderService;

  const page = (over: Partial<Page> & { revision?: string } = {}) => ({
    id: 'page-1',
    revision: '101',
    spaceId: 'space-1',
    workspaceId: 'ws-1',
    title: 'Title',
    content: textDoc('hello'),
    ...over,
  });

  let pending: PageHistory['attributions'];
  let storedPage: ReturnType<typeof page>;
  let storedVersion: Partial<PageHistory>;

  const comparisonRow = (
    current: typeof storedPage,
    latest?: typeof storedVersion,
  ) =>
    current && {
      title: current.title,
      content: current.content,
      revision: current.revision,
      lastId: latest?.id,
      lastTitle: latest?.title,
      lastContent: latest?.content,
    };

  beforeEach(() => {
    storedPage = page();
    pending = [{ userId: 'u1', source: 'editor' }];
    storedVersion = undefined;
    historyRepo = {
      findHistoryComparison: jest.fn(() =>
        comparisonRow(storedPage, storedVersion),
      ),
      findPageLastHistory: jest.fn(() => storedVersion),
      saveHistory: jest.fn().mockResolvedValue({ id: 'new-history' }),
      updateAttributions: jest.fn(),
    };
    pageRepo = {
      findById: jest.fn(() => storedPage),
      takePendingAttributions: jest.fn(() => pending),
    };
    const db = {
      transaction: () => ({ execute: (callback) => callback(trx) }),
    };
    watcherService = {
      addPageWatchers: jest.fn().mockResolvedValue(undefined),
    };
    notificationQueue = { add: jest.fn().mockResolvedValue(undefined) };
    generalQueue = { add: jest.fn().mockResolvedValue(undefined) };
    service = new PageHistoryRecorderService(
      historyRepo,
      pageRepo,
      db as any,
      watcherService,
      notificationQueue,
      generalQueue,
    );
  });

  it('starts the history worker only at application bootstrap', () => {
    expect(Reflect.getMetadata(WORKER_METADATA, HistoryProcessor)).toMatchObject({
      autorun: false,
    });
    const processor = new HistoryProcessor(service, null);
    const run = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(processor, 'worker', 'get').mockReturnValue({ run } as any);
    processor.onApplicationBootstrap();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('drains a pre-upgrade job after commit, keeping both old and new contributors', async () => {
    const redis = {
      smembers: jest.fn().mockResolvedValue(['u1', 'u2']),
      srem: jest.fn(),
    };
    const processor = new HistoryProcessor(service, { getOrThrow: () => redis } as any);
    const job = { name: 'page-history', data: { pageId: 'page-1' } } as Job;
    const ai = { userId: 'u1', source: 'docmost_ai' };
    pending = [ai];
    storedVersion = { id: 'last', content: textDoc('old') };
    historyRepo.saveHistory.mockRejectedValueOnce(new Error('rollback'));

    await expect(processor.process(job)).rejects.toThrow('rollback');
    expect(redis.srem).not.toHaveBeenCalled();
    await processor.process(job);
    expect(historyRepo.saveHistory).toHaveBeenLastCalledWith(expect.anything(), {
      contributorIds: ['u1', 'u2'],
      attributions: [ai],
      copyCurrentContent: true,
      trx,
    });
    expect(watcherService.addPageWatchers.mock.calls[1][0]).toEqual(['u1', 'u2']);
    expect(notificationQueue.add.mock.calls[0][1].actorIds).toEqual(['u1', 'u2']);
    expect(redis.srem).toHaveBeenCalledWith('history:contributors:page-1', 'u1', 'u2');
  });

  it.each(['old worker', 'verification'])(
    'completes the same version when %s records one side of an upgrade first',
    async (first) => {
      const ai = [{ userId: 'u1', source: 'docmost_ai' }];
      const oldFirst = first === 'old worker';
      storedPage = page({ updatedAt: new Date(100) });
      pending = oldFirst ? ai : [];
      storedVersion = {
        id: 'last',
        title: 'Title',
        content: textDoc('hello'),
        createdAt: new Date(200),
        pageId: 'page-1',
        spaceId: 'space-1',
        workspaceId: 'ws-1',
        contributorIds: oldFirst ? ['u2'] : ['u1'],
        attributions: oldFirst ? null : ai,
      };
      const id = await service.recordPageHistory('page-1', {
        legacyContributorIds: oldFirst ? [] : ['u2'],
      });
      expect(id).toBe('last');
      expect(historyRepo.saveHistory).not.toHaveBeenCalled();
      expect(historyRepo.updateAttributions).toHaveBeenCalledWith(
        'last', expect.arrayContaining(['u1', 'u2']), ai, trx,
      );
      expect(watcherService.addPageWatchers).toHaveBeenCalledWith(
        [oldFirst ? 'u1' : 'u2'], 'page-1', 'space-1', 'ws-1', trx,
      );
      expect(notificationQueue.add).not.toHaveBeenCalled();
    },
  );

  it('leaves a legacy version alone when newer edits reverted to its content', async () => {
    storedPage = page({ updatedAt: new Date(300) });
    storedVersion = {
      id: 'last', title: 'Title', content: textDoc('hello'),
      attributions: null, createdAt: new Date(200),
    };
    await service.recordPageHistory('page-1');
    expect(historyRepo.updateAttributions).not.toHaveBeenCalled();
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when content and title are equal', async () => {
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when only block ids and defaults changed', async () => {
    storedPage = page({
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'block-1', dir: 'auto', indent: 0 },
            content: [{ type: 'text', text: 'hello' }],
          },
        ],
      },
    });
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when only a comment changed', async () => {
    storedPage = page({
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'hello',
                marks: [
                  {
                    type: 'comment',
                    attrs: { commentId: 'comment-1', resolved: true },
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('reuses the latest version when the title only differs in whitespace', async () => {
    storedPage = page({ title: ' Title  ' });
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('loads both bodies and compares them before locking the page', async () => {
    const compare = jest.spyOn(comparison, 'isSameDocumentContent');
    storedVersion = { id: 'last', title: 'Title', content: textDoc('old') };
    pageRepo.findById.mockImplementation((_, opts) => {
      expect(compare).toHaveBeenCalledTimes(1);
      expect(opts.withLock).toBe(true);
      expect(opts.includeRevision).toBe(true);
      expect(opts.includeContent).toBeFalsy();
      return page({ content: undefined });
    });

    try {
      await expect(service.recordPageHistory('page-1')).resolves.toBe(
        'new-history',
      );
      expect(compare).toHaveBeenCalledTimes(1);
      expect(historyRepo.findHistoryComparison).toHaveBeenCalledTimes(1);
      expect(historyRepo.findPageLastHistory).toHaveBeenCalledWith('page-1', { trx });
      expect(historyRepo.saveHistory.mock.calls[0][0].content).toEqual(
        textDoc('hello'),
      );
    } finally {
      compare.mockRestore();
    }
  });

  it('rechecks a racing edit even with the same timestamp and includes all its sources', async () => {
    const updatedAt = new Date(100);
    const earlier = page({ updatedAt });
    const edits = [
      { userId: 'u1', source: 'editor' },
      { userId: 'u2', source: 'mcp', client: 'claude' },
    ];
    const newer = page({
      updatedAt,
      revision: '102',
      content: textDoc('changed'),
    });
    pending = edits;
    storedPage = newer;
    storedVersion = {
      id: 'last',
      title: earlier.title,
      content: earlier.content,
    };
    historyRepo.findHistoryComparison.mockResolvedValueOnce(
      comparisonRow(earlier, storedVersion),
    );

    await expect(service.recordPageHistory('page-1')).resolves.toBe('new-history');
    expect(historyRepo.findHistoryComparison).toHaveBeenCalledTimes(2);
    expect(historyRepo.findHistoryComparison).toHaveBeenLastCalledWith(
      'page-1',
      undefined,
    );
    expect(pageRepo.findById).toHaveBeenCalledTimes(2);
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.objectContaining({ content: newer.content }),
      expect.objectContaining({
        contributorIds: ['u1', 'u2'],
        attributions: edits,
        trx,
      }),
    );
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledTimes(1);
    expect(notificationQueue.add).toHaveBeenCalledTimes(1);
  });

  it('finishes under lock on a second conflict and consumes only the final batch', async () => {
    const edits = [
      { userId: 'u1', source: 'docmost_ai' },
      { userId: 'u2', source: 'mcp', client: 'chatgpt' },
    ];
    storedPage = page({
      revision: '103',
      content: textDoc('final'),
    });
    pending = edits;
    historyRepo.findHistoryComparison
      .mockResolvedValueOnce(comparisonRow(page()))
      .mockResolvedValueOnce(comparisonRow(page({ revision: '102' })));
    pageRepo.findById.mockResolvedValueOnce(page({ revision: '102' }));

    await expect(service.recordPageHistory('page-1')).resolves.toBe('new-history');
    expect(pageRepo.findById).toHaveBeenCalledTimes(2);
    expect(historyRepo.findHistoryComparison).toHaveBeenLastCalledWith('page-1', trx);
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledTimes(1);
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.objectContaining({ content: textDoc('final') }),
      expect.objectContaining({ attributions: edits, trx }),
    );
    expect(generalQueue.add).toHaveBeenCalledTimes(1);
  });

  it('reuses a version another worker inserted without changing the page', async () => {
    pending = [];
    const current = page();
    storedPage = current;
    storedVersion = { id: 'winner', title: current.title, content: current.content };
    historyRepo.findHistoryComparison.mockResolvedValueOnce(comparisonRow(current));

    await expect(
      service.recordPageHistory('page-1', { allowEmpty: true }),
    ).resolves.toBe('winner');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(generalQueue.add).not.toHaveBeenCalled();
  });

  it('does not consume credits or notify if the page disappeared before locking', async () => {
    pageRepo.findById.mockResolvedValueOnce(undefined);
    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(pageRepo.takePendingAttributions).not.toHaveBeenCalled();
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(generalQueue.add).not.toHaveBeenCalled();
  });

  it('saves the original title and tool credit inside the conversion transaction', async () => {
    const conversionTrx = { conversion: true } as any;
    storedPage = page({ title: 'Page title', content: null });
    pending = [{ userId: 'u1', source: 'mcp' }];

    await service.recordBeforeBaseConversion('page-1', conversionTrx);
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith(
      'page-1',
      conversionTrx,
    );
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Page title' }),
      expect.objectContaining({ attributions: pending, trx: conversionTrx }),
    );
    expect(generalQueue.add).not.toHaveBeenCalled();
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('ignores a delayed job after conversion without crediting the Base rename', async () => {
    storedVersion = { id: 'last', title: 'Page title', content: null };
    storedPage = page({ isBase: true, title: 'Base title', content: null });
    pending = [];

    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(generalQueue.add).not.toHaveBeenCalled();
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('keeps a later body edit that committed after conversion', async () => {
    storedVersion = { id: 'last', title: 'Title', content: textDoc('old') };
    storedPage = page({ isBase: true });

    await service.recordPageHistory('page-1');
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.objectContaining({ content: storedPage.content }),
      expect.objectContaining({ attributions: pending, contributorIds: ['u1'] }),
    );
  });

  it('preserves a trashed page for restore without sending an update', async () => {
    storedVersion = { id: 'last', title: 'Old title', content: null };
    storedPage = page({ deletedAt: new Date(), content: null });

    await expect(service.recordPageHistory('page-1')).resolves.toBe('new-history');
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Title' }),
      expect.objectContaining({ attributions: pending, trx }),
    );
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('inserts a version when the content changed', async () => {
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('old'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe(
      'new-history',
    );
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
      contributorIds: ['u1'],
      attributions: [{ userId: 'u1', source: 'editor' }],
      copyCurrentContent: true,
      trx,
    });
    expect(watcherService.addPageWatchers).toHaveBeenCalledWith(
      ['u1'],
      'page-1',
      'space-1',
      'ws-1',
      trx,
    );
    expect(generalQueue.add).toHaveBeenCalledWith(
      QueueJob.PAGE_BACKLINKS,
      expect.objectContaining({ pageId: 'page-1', workspaceId: 'ws-1' }),
    );
  });

  it('preserves all sources but watches and notifies each person once', async () => {
    const attributions = [
      { userId: 'u1', source: 'editor' },
      { userId: 'u1', source: 'docmost_ai' },
      { userId: 'u2', source: 'mcp', client: 'claude' },
    ];
    pending = attributions;
    storedVersion = { id: 'last', content: textDoc('old') };

    await service.recordPageHistory('page-1');
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
      contributorIds: ['u1', 'u2'],
      attributions,
      copyCurrentContent: true,
      trx,
    });
    expect(watcherService.addPageWatchers.mock.calls[0][0]).toEqual(['u1', 'u2']);
    expect(notificationQueue.add.mock.calls[0][1].actorIds).toEqual(['u1', 'u2']);
  });

  it('inserts a version when only the title changed', async () => {
    storedPage = page({ title: 'New title' });
    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    };

    await expect(service.recordPageHistory('page-1')).resolves.toBe(
      'new-history',
    );
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it.each(['editor', 'mcp', 'docmost_ai'])(
    'includes a first title-only edit from %s',
    async (source) => {
      const attributions = [{ userId: 'u1', source }];
      storedPage = page({ content: emptyDoc });
      pending = attributions;
      await service.recordPageHistory('page-1');
      expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
        contributorIds: ['u1'],
        attributions,
        copyCurrentContent: true,
        trx,
      });
    },
  );

  it('skips an empty first version by default', async () => {
    storedPage = page({ title: '', content: emptyDoc });

    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith('page-1', trx);
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('records an empty first version with allowEmpty', async () => {
    storedPage = page({ title: '', content: emptyDoc });

    await expect(
      service.recordPageHistory('page-1', { allowEmpty: true }),
    ).resolves.toBe('new-history');
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it('records a first version for a never-edited page with allowEmpty', async () => {
    storedPage = page({ content: null });

    await expect(
      service.recordPageHistory('page-1', { allowEmpty: true }),
    ).resolves.toBe('new-history');
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it('drains and inserts in the same transaction so both roll back on failure', async () => {
    historyRepo.saveHistory.mockRejectedValue(new Error('boom'));

    await expect(service.recordPageHistory('page-1')).rejects.toThrow('boom');
    expect(pageRepo.findById).toHaveBeenCalledWith('page-1', expect.objectContaining({
      withLock: true, trx,
    }));
    expect(pageRepo.takePendingAttributions).toHaveBeenCalledWith('page-1', trx);
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ trx }),
    );
  });

  it('returns null for a missing page', async () => {
    storedPage = undefined;

    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(pageRepo.takePendingAttributions).not.toHaveBeenCalled();
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it.each([null, emptyDoc])(
    'notifies on the first body edit after a title-only version with body %p',
    async (content) => {
      storedVersion = { id: 'last', title: 'Title', content };
      await service.recordPageHistory('page-1');
      expect(notificationQueue.add).toHaveBeenCalledWith(
        QueueJob.PAGE_UPDATED,
        expect.objectContaining({ pageId: 'page-1', actorIds: ['u1'] }),
      );
    },
  );

  it('queues the page updated notification only with contributors and a previous version', async () => {
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).not.toHaveBeenCalled();

    storedVersion = {
      id: 'last',
      title: 'Title',
      content: textDoc('old'),
    };
    pending = [];
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).not.toHaveBeenCalled();

    pending = [{ userId: 'u1', source: 'editor' }];
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).toHaveBeenCalledWith(
      QueueJob.PAGE_UPDATED,
      expect.objectContaining({ pageId: 'page-1', actorIds: ['u1'] }),
    );
  });
});
