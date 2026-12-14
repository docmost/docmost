import { PageHistoryRecorderService } from './page-history-recorder.service';
import { QueueJob } from '../../integrations/queue/constants';
import { HistoryProcessor } from '../processors/history.processor';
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

  const page = (over: any = {}) => ({
    id: 'page-1',
    spaceId: 'space-1',
    workspaceId: 'ws-1',
    title: 'Title',
    content: textDoc('hello'),
    pendingHistoryAttributions: [{ userId: 'u1', source: 'editor' }],
    ...over,
  });

  beforeEach(() => {
    historyRepo = {
      findPageLastHistory: jest.fn(),
      saveHistory: jest.fn().mockResolvedValue({ id: 'new-history' }),
      updateAttributions: jest.fn(),
    };
    pageRepo = { findById: jest.fn(), clearPendingAttributions: jest.fn() };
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

  it('drains a pre-upgrade job after commit, keeping both old and new contributors', async () => {
    const redis = {
      smembers: jest.fn().mockResolvedValue(['u1', 'u2']),
      srem: jest.fn(),
    };
    const processor = new HistoryProcessor(service, { getOrThrow: () => redis } as any);
    const job = { name: 'page-history', data: { pageId: 'page-1' } } as Job;
    const ai = { userId: 'u1', source: 'docmost_ai' };
    pageRepo.findById.mockResolvedValue(page({ pendingHistoryAttributions: [ai] }));
    historyRepo.findPageLastHistory.mockResolvedValue({ content: textDoc('old') });
    historyRepo.saveHistory.mockRejectedValueOnce(new Error('rollback'));

    await expect(processor.process(job)).rejects.toThrow('rollback');
    expect(redis.srem).not.toHaveBeenCalled();
    await processor.process(job);
    expect(historyRepo.saveHistory).toHaveBeenLastCalledWith(expect.anything(), {
      contributorIds: ['u1', 'u2'],
      attributions: [ai],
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
      pageRepo.findById.mockResolvedValue(page({
        updatedAt: new Date(100),
        pendingHistoryAttributions: oldFirst ? ai : null,
      }));
      historyRepo.findPageLastHistory.mockResolvedValue({
        id: 'last',
        title: 'Title',
        content: textDoc('hello'),
        createdAt: new Date(200),
        pageId: 'page-1',
        spaceId: 'space-1',
        workspaceId: 'ws-1',
        contributorIds: oldFirst ? ['u2'] : ['u1'],
        attributions: oldFirst ? null : ai,
      });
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
    pageRepo.findById.mockResolvedValue(page({ updatedAt: new Date(300) }));
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last', title: 'Title', content: textDoc('hello'),
      attributions: null, createdAt: new Date(200),
    });
    await service.recordPageHistory('page-1');
    expect(historyRepo.updateAttributions).not.toHaveBeenCalled();
    expect(pageRepo.clearPendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when content and title are equal', async () => {
    pageRepo.findById.mockResolvedValue(page());
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(pageRepo.clearPendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when only block ids and defaults changed', async () => {
    pageRepo.findById.mockResolvedValue(
      page({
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
      }),
    );
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
    expect(pageRepo.clearPendingAttributions).toHaveBeenCalledWith('page-1', trx);
  });

  it('reuses the latest version when only a comment changed', async () => {
    pageRepo.findById.mockResolvedValue(
      page({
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
      }),
    );
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('reuses the latest version when the title only differs in whitespace', async () => {
    pageRepo.findById.mockResolvedValue(page({ title: ' Title  ' }));
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe('last');
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('inserts a version when the content changed', async () => {
    pageRepo.findById.mockResolvedValue(page());
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('old'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe(
      'new-history',
    );
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
      contributorIds: ['u1'],
      attributions: [{ userId: 'u1', source: 'editor' }],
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
    pageRepo.findById.mockResolvedValue(
      page({ pendingHistoryAttributions: attributions }),
    );
    historyRepo.findPageLastHistory.mockResolvedValue({ content: textDoc('old') });

    await service.recordPageHistory('page-1');
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
      contributorIds: ['u1', 'u2'],
      attributions,
      trx,
    });
    expect(watcherService.addPageWatchers.mock.calls[0][0]).toEqual(['u1', 'u2']);
    expect(notificationQueue.add.mock.calls[0][1].actorIds).toEqual(['u1', 'u2']);
  });

  it('inserts a version when only the title changed', async () => {
    pageRepo.findById.mockResolvedValue(page({ title: 'New title' }));
    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('hello'),
    });

    await expect(service.recordPageHistory('page-1')).resolves.toBe(
      'new-history',
    );
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it.each(['editor', 'mcp', 'docmost_ai'])(
    'includes a first title-only edit from %s',
    async (source) => {
      const attributions = [{ userId: 'u1', source }];
      pageRepo.findById.mockResolvedValue(
        page({ content: emptyDoc, pendingHistoryAttributions: attributions }),
      );
      await service.recordPageHistory('page-1');
      expect(historyRepo.saveHistory).toHaveBeenCalledWith(expect.anything(), {
        contributorIds: ['u1'],
        attributions,
        trx,
      });
    },
  );

  it('skips an empty first version by default', async () => {
    pageRepo.findById.mockResolvedValue(page({ title: '', content: emptyDoc }));
    historyRepo.findPageLastHistory.mockResolvedValue(undefined);

    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(pageRepo.clearPendingAttributions).toHaveBeenCalledWith('page-1', trx);
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it('records an empty first version with allowEmpty', async () => {
    pageRepo.findById.mockResolvedValue(page({ title: '', content: emptyDoc }));
    historyRepo.findPageLastHistory.mockResolvedValue(undefined);

    await expect(
      service.recordPageHistory('page-1', { allowEmpty: true }),
    ).resolves.toBe('new-history');
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it('records a first version for a never-edited page with allowEmpty', async () => {
    pageRepo.findById.mockResolvedValue(page({ content: null }));
    historyRepo.findPageLastHistory.mockResolvedValue(undefined);

    await expect(
      service.recordPageHistory('page-1', { allowEmpty: true }),
    ).resolves.toBe('new-history');
    expect(historyRepo.saveHistory).toHaveBeenCalledTimes(1);
  });

  it('drains and inserts in the same transaction so both roll back on failure', async () => {
    pageRepo.findById.mockResolvedValue(page());
    historyRepo.findPageLastHistory.mockResolvedValue(undefined);
    historyRepo.saveHistory.mockRejectedValue(new Error('boom'));

    await expect(service.recordPageHistory('page-1')).rejects.toThrow('boom');
    expect(pageRepo.findById).toHaveBeenCalledWith('page-1', expect.objectContaining({
      includePendingAttributions: true, withLock: true, trx,
    }));
    expect(pageRepo.clearPendingAttributions).toHaveBeenCalledWith('page-1', trx);
    expect(historyRepo.saveHistory).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ trx }),
    );
  });

  it('returns null for a missing page', async () => {
    pageRepo.findById.mockResolvedValue(undefined);

    await expect(service.recordPageHistory('page-1')).resolves.toBeNull();
    expect(pageRepo.clearPendingAttributions).not.toHaveBeenCalled();
    expect(historyRepo.saveHistory).not.toHaveBeenCalled();
  });

  it.each([null, emptyDoc])(
    'notifies on the first body edit after a title-only version with body %p',
    async (content) => {
      pageRepo.findById.mockResolvedValue(page());
      historyRepo.findPageLastHistory.mockResolvedValue({ id: 'last', title: 'Title', content });
      await service.recordPageHistory('page-1');
      expect(notificationQueue.add).toHaveBeenCalledWith(
        QueueJob.PAGE_UPDATED,
        expect.objectContaining({ pageId: 'page-1', actorIds: ['u1'] }),
      );
    },
  );

  it('queues the page updated notification only with contributors and a previous version', async () => {
    pageRepo.findById.mockResolvedValue(page());

    historyRepo.findPageLastHistory.mockResolvedValue(undefined);
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).not.toHaveBeenCalled();

    historyRepo.findPageLastHistory.mockResolvedValue({
      id: 'last',
      title: 'Title',
      content: textDoc('old'),
    });
    pageRepo.findById.mockResolvedValue(page({ pendingHistoryAttributions: null }));
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).not.toHaveBeenCalled();

    pageRepo.findById.mockResolvedValue(page());
    await service.recordPageHistory('page-1');
    expect(notificationQueue.add).toHaveBeenCalledWith(
      QueueJob.PAGE_UPDATED,
      expect.objectContaining({ pageId: 'page-1', actorIds: ['u1'] }),
    );
  });
});
