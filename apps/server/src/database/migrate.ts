import { DatabaseMigrator } from './database-migrator';
import * as path from 'path';
import { promises as fs } from 'fs';
import { Kysely, FileMigrationProvider } from 'kysely';
import { run } from 'kysely-migration-cli';
import * as dotenv from 'dotenv';
import { envPath, normalizePostgresUrl } from '../common/helpers';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');

dotenv.config({ path: envPath });

const migrationFolder = path.join(__dirname, './migrations');

const databaseUrl = normalizePostgresUrl(process.env.DATABASE_URL);

const db = new Kysely<any>({
  dialect: new PostgresJSDialect({
    postgres: postgres(databaseUrl),
  }),
});

const migrator = new DatabaseMigrator(
  {
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder,
    }),
  },
  databaseUrl,
);

run(db, migrator, migrationFolder);
