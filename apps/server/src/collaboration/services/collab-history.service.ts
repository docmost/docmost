import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { JobsOptions, Queue } from 'bullmq';
import { QueueJob, QueueName } from '../../integrations/queue/constants';
import { IPageHistoryJob } from '../../integrations/queue/constants/queue.interface';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { HISTORY_FAST_INTERVAL, HISTORY_FAST_THRESHOLD } from '../constants';

@Injectable()
export class CollabHistoryService {
  private readonly logger = new Logger(CollabHistoryService.name);
  private recoveryCursor?: { id: string; updatedAt: Date };

  constructor(
    @InjectQueue(QueueName.HISTORY_QUEUE) private readonly historyQueue: Queue,
    private readonly environmentService: EnvironmentService,
    private readonly pageRepo: PageRepo,
  ) {}

  // Keep one follow-up job for edits committed during an active snapshot.
  private historyOptions(pageId: string, delay: number): JobsOptions {
    return { delay, deduplication: { id: pageId, keepLastIfActive: true } };
  }

  async enqueuePageHistory(page: { id: string; createdAt: Date }): Promise<void> {
    const pageAge = Date.now() - new Date(page.createdAt).getTime();
    const delay =
      pageAge < HISTORY_FAST_THRESHOLD
        ? HISTORY_FAST_INTERVAL
        : this.environmentService.getPageHistoryInterval();

    try {
      await this.historyQueue.add(
        QueueJob.PAGE_HISTORY,
        { pageId: page.id } satisfies IPageHistoryJob,
        this.historyOptions(page.id, delay),
      );
    } catch (err) {
      this.logger.error({ err, pageId: page.id }, 'Failed to queue page history');
    }
  }

  async enqueueNewPages(pageIds: string[]): Promise<void> {
    await this.enqueuePages(pageIds, HISTORY_FAST_INTERVAL);
  }

  // Pending edits survive a failed enqueue or an exhausted worker retry.
  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async recoverPageHistory(): Promise<void> {
    const limit = 100;
    const now = Date.now();
    const pages = await this.pageRepo.findOverdueHistory({
      fastCutoff: new Date(now - HISTORY_FAST_INTERVAL),
      cutoff: new Date(now - this.environmentService.getPageHistoryInterval()),
      fastThreshold: HISTORY_FAST_THRESHOLD,
      after: this.recoveryCursor,
      limit,
    });
    this.recoveryCursor = pages.length === limit ? pages[limit - 1] : undefined;
    if (pages.length) await this.enqueuePages(pages.map((page) => page.id), 0);
  }

  private async enqueuePages(pageIds: string[], delay: number): Promise<void> {
    try {
      await this.historyQueue.addBulk(
        pageIds.map((pageId) => ({
          name: QueueJob.PAGE_HISTORY,
          data: { pageId } satisfies IPageHistoryJob,
          opts: this.historyOptions(pageId, delay),
        })),
      );
    } catch (err) {
      this.logger.error({ err }, 'Failed to queue page histories');
    }
  }
}
