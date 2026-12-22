import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { SpaceService } from './space.service';
import {
  DEFAULT_TRASH_RETENTION_DAYS,
  MAX_TRASH_RETENTION_DAYS,
} from '../../../common/helpers/constants';

@Injectable()
export class SpaceTrashCleanupService {
  private readonly logger = new Logger(SpaceTrashCleanupService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly spaceRepo: SpaceRepo,
    private readonly spaceService: SpaceService,
  ) {}

  @Interval('space-trash-cleanup', 24 * 60 * 60 * 1000) // every 24 hours
  async cleanupExpiredSpaces() {
    try {
      this.logger.debug('Starting space trash cleanup job');

      const workspaces = await this.db
        .selectFrom('workspaces')
        .select(['id', 'trashRetentionDays'])
        .where('deletedAt', 'is', null)
        .execute();

      let totalCleaned = 0;

      for (const workspace of workspaces) {
        const retentionDays = Math.min(
          workspace.trashRetentionDays ?? DEFAULT_TRASH_RETENTION_DAYS,
          MAX_TRASH_RETENTION_DAYS,
        );

        const retentionDate = new Date();
        retentionDate.setDate(retentionDate.getDate() - retentionDays);

        const spaceIds = await this.spaceRepo.getTrashedSpaceIdsBefore(
          workspace.id,
          retentionDate,
        );

        for (const spaceId of spaceIds) {
          try {
            await this.spaceService.permanentlyDeleteSpace(
              spaceId,
              workspace.id,
              { bySystem: true, trashedBefore: retentionDate },
            );
            totalCleaned++;
          } catch (error) {
            if (error instanceof NotFoundException) {
              this.logger.debug(`Space ${spaceId} was already purged`);
              continue;
            }
            this.logger.error(
              `Failed to purge space ${spaceId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
              error instanceof Error ? error.stack : undefined,
            );
          }
        }
      }

      this.logger.debug(
        totalCleaned > 0
          ? `Space trash cleanup completed: ${totalCleaned} spaces purged`
          : 'No expired trashed spaces to purge',
      );
    } catch (error) {
      this.logger.error(
        'Space trash cleanup job failed',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
