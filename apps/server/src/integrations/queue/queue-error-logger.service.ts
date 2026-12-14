import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { WorkerHost } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

// BullMQ prints errors of a queue or worker without an error listener through console.error
@Injectable()
export class QueueErrorLoggerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(QueueErrorLoggerService.name);

  constructor(private readonly discoveryService: DiscoveryService) {}

  onApplicationBootstrap() {
    for (const { instance } of this.discoveryService.getProviders()) {
      const emitter =
        instance instanceof Queue
          ? instance
          : instance instanceof WorkerHost
            ? instance.worker
            : undefined;
      if (!emitter || emitter.listenerCount('error') > 0) continue;

      const label = `${emitter instanceof Queue ? 'Queue' : 'Worker'} ${emitter.name}`;
      emitter.on('error', (err: Error) =>
        this.logger.error({ err }, `${label} failed`),
      );
    }
  }
}
