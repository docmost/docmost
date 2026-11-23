import { DatabaseMigrator } from '../database-migrator';
import { Injectable, Logger } from '@nestjs/common';
import * as path from 'path';
import { promises as fs } from 'fs';
import { FileMigrationProvider } from 'kysely';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { normalizePostgresUrl } from '../../common/helpers';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';

@Injectable()
export class MigrationService {
  private readonly logger = new Logger(`Database${MigrationService.name}`);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly environment: EnvironmentService,
  ) {}

  async migrateToLatest(): Promise<void> {
    const migrator = new DatabaseMigrator(
      {
        db: this.db,
        provider: new FileMigrationProvider({
          fs,
          path,
          migrationFolder: path.join(__dirname, '..', 'migrations'),
        }),
      },
      normalizePostgresUrl(this.environment.getDatabaseURL()),
    );

    const { error, results } = await migrator.migrateToLatest();

    if (!error && results && results.length === 0) {
      this.logger.log('No pending database migrations');
      return;
    }

    results?.forEach((it) => {
      if (it.status === 'Success') {
        this.logger.log(
          `Migration "${it.migrationName}" executed successfully`,
        );
      } else if (it.status === 'Error') {
        this.logger.error(`Failed to execute migration "${it.migrationName}"`);
      }
    });

    if (error) {
      this.logger.error('Failed to run database migration. Exiting program.');
      this.logger.error(error);
      process.exit(1);
    }
  }
}
