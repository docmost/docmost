import { Module } from '@nestjs/common';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';
import { EnvironmentModule } from '../../integrations/environment/environment.module';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { CollaborationModule } from '../collaboration.module';
import { DatabaseModule } from '@docmost/db/database.module';
import { QueueModule } from '../../integrations/queue/queue.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { HealthModule } from '../../integrations/health/health.module';
import { CollaborationController } from './collaboration.controller';
import { LoggerModule } from '../../common/logger/logger.module';
import { RedisModule } from '@nestjs-labs/nestjs-ioredis';
import { RedisConfigService } from '../../integrations/redis/redis-config.service';
import { CaslModule } from '../../core/casl/casl.module';
import { CacheModule } from '@nestjs/cache-manager';
import KeyvRedis, { defaultReconnectStrategy } from '@keyv/redis';
import { parseRedisUrl } from '../../common/helpers';

const enterpriseModules = [];
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const analytics = require('../../ee/analytics/analytics-collab.module');
  enterpriseModules.push(analytics.AnalyticsCollabModule);
} catch (err) {
  if (
    (err as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND' ||
    process.env.CLOUD === 'true'
  ) {
    throw err;
  }
}

@Module({
  imports: [
    ...enterpriseModules,
    LoggerModule,
    // the API server runs migrations
    DatabaseModule.forRoot({ runMigrations: false }),
    EnvironmentModule,
    CaslModule,
    CollaborationModule,
    QueueModule,
    HealthModule,
    EventEmitterModule.forRoot(),
    RedisModule.forRootAsync({
      useClass: RedisConfigService,
    }),
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: async (environmentService: EnvironmentService) => {
        const redisUrl = environmentService.getRedisUrl();
        const { family, tls } = parseRedisUrl(redisUrl);

        return {
          ttl: 5 * 1000,
          stores: [
            new KeyvRedis({
              url: redisUrl,
              socket: {
                family,
                reconnectStrategy: defaultReconnectStrategy,
                ...tls,
              },
            }),
          ],
        };
      },
      inject: [EnvironmentService],
    }),
  ],
  controllers: [
    AppController,
    ...(process.env.COLLAB_SHOW_STATS?.toLowerCase() === 'true'
      ? [CollaborationController]
      : []),
  ],
  providers: [AppService],
})
export class CollabAppModule {}
