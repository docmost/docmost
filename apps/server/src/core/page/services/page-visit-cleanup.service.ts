import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RedisService } from '@nestjs-labs/nestjs-ioredis';
import { PageRepo } from '@docmost/db/repos/page/page.repo';

@Injectable()
export class PageVisitCleanupService {
  constructor(
    private readonly pageRepo: PageRepo,
    private readonly redisService: RedisService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { timeZone: 'UTC', waitForCompletion: true })
  async cleanupPageVisits(): Promise<void> {
    const redis = this.redisService.getOrThrow();
    const hour = Math.floor(Date.now() / 3_600_000);
    const claimed = await redis.set(
      `page-visits:cleanup:${hour}`, '1', 'EX', 3600, 'NX',
    );
    if (!claimed) return;

    // Share the last successful cutoff with whichever server runs next.
    const sinceKey = 'page-visits:cleanup:since';
    const since = await redis.get(sinceKey);
    const next = await this.pageRepo.trimPageVisits(
      since ? new Date(since) : undefined,
    );
    await redis.set(sinceKey, next.toISOString());
  }
}
