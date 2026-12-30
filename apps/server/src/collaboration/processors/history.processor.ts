import {
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { RedisService } from '@nestjs-labs/nestjs-ioredis';
import { QueueJob, QueueName } from '../../integrations/queue/constants';
import { IPageHistoryJob } from '../../integrations/queue/constants/queue.interface';
import { PageHistoryRecorderService } from '../services/page-history-recorder.service';

@Processor(QueueName.HISTORY_QUEUE, { autorun: false })
export class HistoryProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(HistoryProcessor.name);

  constructor(
    private readonly pageHistoryRecorder: PageHistoryRecorderService,
    private readonly redisService: RedisService,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    // The global DatabaseModule finishes API migrations before this hook.
    void this.worker.run().catch((err) => {
      this.logger.error('History worker stopped unexpectedly', err);
    });
  }

  async process(job: Job<IPageHistoryJob, void>): Promise<void> {
    const { pageId } = job.data;
    if (job.name === QueueJob.PAGE_HISTORY) {
      await this.pageHistoryRecorder.recordPageHistory(pageId);
    } else if (job.name === QueueJob.LEGACY_PAGE_HISTORY) {
      // Acknowledge only the old writer's contributors, after the snapshot commits.
      const redis = this.redisService.getOrThrow();
      const key = 'history:contributors:' + pageId;
      const legacyContributorIds = await redis.smembers(key);
      await this.pageHistoryRecorder.recordPageHistory(pageId, {
        legacyContributorIds,
      });
      if (legacyContributorIds.length)
        await redis.srem(key, ...legacyContributorIds);
    }
  }

  @OnWorkerEvent('active')
  onActive(job: Job) {
    this.logger.debug(`Processing ${job.name} for page: ${job.data.pageId}`);
  }

  @OnWorkerEvent('failed')
  onError(job: Job) {
    this.logger.error(
      `Failed ${job.name} for page: ${job.data.pageId}. Reason: ${job.failedReason}`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
    }
  }
}
