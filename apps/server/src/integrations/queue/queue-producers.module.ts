import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DiscoveryModule } from '@nestjs/core';
import { QueueErrorLoggerService } from './queue-error-logger.service';
import { createQueueRegistrations } from './queue.registrations';

// Global so @InjectQueue tokens resolve anywhere, in the app and in worker contexts.
@Global()
@Module({
  imports: [DiscoveryModule, ...createQueueRegistrations()],
  exports: [BullModule],
  providers: [QueueErrorLoggerService],
})
export class QueueProducersModule {}
