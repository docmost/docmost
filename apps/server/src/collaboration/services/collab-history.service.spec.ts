import { Logger } from '@nestjs/common';
import { CollabHistoryService } from './collab-history.service';
import { QueueJob } from '../../integrations/queue/constants';

describe('CollabHistoryService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('requeues overdue work after a failed enqueue without waiting for another edit', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const queue = {
      add: jest.fn().mockRejectedValue(new Error('queue unavailable')),
      addBulk: jest.fn(),
    };
    const repo = {
      findOverdueHistory: jest.fn()
        .mockResolvedValueOnce([{ id: 'page' }])
        .mockResolvedValueOnce([]),
    };
    const history = new CollabHistoryService(
      queue as any,
      { getPageHistoryInterval: () => 300_000 } as any,
      repo as any,
    );
    await history.enqueuePageHistory({ id: 'page', createdAt: new Date(0) });
    await history.recoverPageHistory();
    await history.recoverPageHistory();
    expect(queue.addBulk).toHaveBeenCalledTimes(1);
    expect(queue.addBulk).toHaveBeenCalledWith([{
      name: QueueJob.PAGE_HISTORY,
      data: { pageId: 'page' },
      opts: { delay: 0, deduplication: { id: 'page', keepLastIfActive: true } },
    }]);
  });
});
