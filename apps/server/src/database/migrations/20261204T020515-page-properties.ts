import { type Kysely, sql, type Transaction } from 'kysely';
import { setTimeout as delay } from 'node:timers/promises';
import {
  addPageVerificationPropertyColumns,
  dropPageVerificationPropertyColumns,
} from '../helpers/page-verification-property-columns';

const tables = ['base_properties', 'base_rows'] as const;

async function shortTransaction(
  db: Kysely<any>,
  work: (trx: Transaction<any>) => Promise<void>,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction().execute(async (trx) => {
        await sql`SET LOCAL lock_timeout = '150ms'`.execute(trx);
        await work(trx);
      });
    } catch (error) {
      const lockUnavailable =
        error instanceof Error && 'code' in error && error.code === '55P03';
      if (!lockUnavailable || attempt >= 119) throw error;
      await delay(250);
    }
  }
}

async function createIndex(
  db: Kysely<any>,
  name: string,
  definition: string,
  unique = false,
) {
  const { rows } = await sql<{ valid: boolean }>`
    SELECT indisvalid AS valid FROM pg_index WHERE indexrelid = to_regclass(${name})
  `.execute(db);
  if (rows[0]?.valid) return;
  // A cancelled concurrent build can leave an invalid index with the same name.
  if (rows.length)
    await sql`DROP INDEX CONCURRENTLY ${sql.id(name)}`.execute(db);
  await sql`CREATE ${sql.raw(unique ? 'UNIQUE' : '')} INDEX CONCURRENTLY ${sql.id(name)}
    ON ${sql.raw(definition)}`.execute(db);
}

export async function up(db: Kysely<any>): Promise<void> {
  if (db.isTransaction)
    throw new Error(
      'Page properties requires an online migration outside a transaction',
    );
  // Keep the legacy PK and its NOT NULL owner through every index build.
  const { rows: keys } = await sql<{ kind: 'p' | 'u' }>`
    SELECT contype AS kind FROM pg_constraint
    WHERE conrelid = 'base_properties'::regclass AND conname = 'base_properties_pkey'
  `.execute(db);
  const replacingPrimaryKey = keys[0]?.kind === 'p';
  if (replacingPrimaryKey) {
    const { rows } = await sql<{ dependent: string }>`
      SELECT conrelid::regclass::text || '.' || conname AS dependent FROM pg_constraint
      WHERE contype = 'f' AND conindid = 'base_properties_pkey'::regclass
    `.execute(db);
    if (rows.length) {
      throw new Error(
        `Page properties needs to replace the Base field primary key. Migrate dependent foreign keys first: ${rows.map((r) => r.dependent).join(', ')}`,
      );
    }
  }
  await shortTransaction(db, async (trx) => {
    await sql`LOCK TABLE base_properties, base_rows, page_verifications IN ACCESS EXCLUSIVE MODE NOWAIT`.execute(
      trx,
    );
    await sql`DO $$ BEGIN
      CREATE TYPE base_property_scope AS ENUM ('baseRows', 'page');
      EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`.execute(trx);
    for (const table of tables) {
      await sql`ALTER TABLE ${sql.id(table)}
        ADD COLUMN IF NOT EXISTS metadata_page_id uuid,
        ADD COLUMN IF NOT EXISTS scope base_property_scope NOT NULL DEFAULT 'baseRows'`.execute(
        trx,
      );
    }
    await addPageVerificationPropertyColumns(trx);
  });

  if (replacingPrimaryKey) {
    await createIndex(
      db,
      'base_properties_page_id_id_key',
      'base_properties (page_id, id)',
      true,
    );
  }
  await createIndex(
    db,
    'base_properties_metadata_page_id_id_key',
    'base_properties (metadata_page_id, id) WHERE metadata_page_id IS NOT NULL',
    true,
  );
  await createIndex(
    db,
    'base_properties_metadata_page_name_alive_unique',
    "base_properties (metadata_page_id, lower(trim(name))) WHERE scope = 'page' AND deleted_at IS NULL",
    true,
  );
  await createIndex(
    db,
    'base_rows_page_values_alive_unique',
    "base_rows (metadata_page_id) WHERE scope = 'page' AND deleted_at IS NULL",
    true,
  );
  // The page FK also needs to find soft-deleted value rows.
  await createIndex(
    db,
    'base_rows_metadata_page_id_idx',
    'base_rows (metadata_page_id) WHERE metadata_page_id IS NOT NULL',
  );

  await shortTransaction(db, async (trx) => {
    await sql`LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE NOWAIT`.execute(trx);
    await sql`LOCK TABLE base_properties, base_rows IN ACCESS EXCLUSIVE MODE NOWAIT`.execute(
      trx,
    );
    if (replacingPrimaryKey) {
      await sql`ALTER TABLE base_properties REPLICA IDENTITY FULL`.execute(trx);
      await sql`ALTER TABLE base_properties DROP CONSTRAINT base_properties_pkey`.execute(
        trx,
      );
      await sql`ALTER TABLE base_properties ADD CONSTRAINT base_properties_pkey
        UNIQUE USING INDEX base_properties_page_id_id_key`.execute(trx);
    } else if (!keys.length) {
      // A development database may already have the former constraint name.
      await sql`ALTER TABLE base_properties RENAME CONSTRAINT
        base_properties_page_id_id_key TO base_properties_pkey`.execute(trx);
    }
    for (const table of tables) {
      const target = sql.id(table);
      const owner = `${table}_scope_owner_check`;
      const fk = `${table}_metadata_page_id_fkey`;
      const { rows } = await sql<{ name: string }>`
        SELECT conname AS name FROM pg_constraint WHERE conrelid = ${table}::regclass
      `.execute(trx);
      const exists = (name: string) => rows.some((r) => r.name === name);
      if (!exists(owner)) {
        await sql`ALTER TABLE ${target} ADD CONSTRAINT ${sql.id(owner)} CHECK (
          (scope = 'baseRows' AND page_id IS NOT NULL AND metadata_page_id IS NULL) OR
          (scope = 'page' AND metadata_page_id IS NOT NULL AND page_id IS NULL)
        ) NOT VALID`.execute(trx);
      }
      if (!exists(fk)) {
        await sql`ALTER TABLE ${target} ADD CONSTRAINT ${sql.id(fk)}
          FOREIGN KEY (metadata_page_id) REFERENCES pages(id) ON DELETE CASCADE NOT VALID`.execute(
          trx,
        );
      }
      await sql`ALTER TABLE ${target} ALTER COLUMN page_id DROP NOT NULL`.execute(
        trx,
      );
    }
  });
  // Validation holds weaker locks after the cutover transaction has committed.
  for (const table of tables) {
    await sql`ALTER TABLE ${sql.id(table)}
      VALIDATE CONSTRAINT ${sql.id(`${table}_scope_owner_check`)},
      VALIDATE CONSTRAINT ${sql.id(`${table}_metadata_page_id_fkey`)}`.execute(
      db,
    );
  }
}

export async function down(db: Kysely<any>): Promise<void> {
  if (!db.isTransaction) return db.transaction().execute(down);

  await sql`LOCK TABLE pages, base_properties, base_rows, page_verifications IN ACCESS EXCLUSIVE MODE NOWAIT`.execute(
    db,
  );
  // Restoring NOT NULL also proves there are no private owners, including soft-deleted entries.
  await sql`DO $$ BEGIN
    ALTER TABLE page_verifications ADD CONSTRAINT page_verifications_no_property_snapshots
      CHECK (verified_properties IS NULL AND rejected_properties IS NULL);
    ALTER TABLE base_properties ALTER COLUMN page_id SET NOT NULL;
    ALTER TABLE base_rows ALTER COLUMN page_id SET NOT NULL;
  EXCEPTION WHEN not_null_violation OR check_violation THEN
    RAISE EXCEPTION 'Cannot roll back page properties while private fields, values or verification snapshots exist. Retain the current schema.';
  END $$`.execute(db);
  await dropPageVerificationPropertyColumns(db);
  await db.schema
    .alterTable('base_properties')
    .dropConstraint('base_properties_pkey')
    .execute();
  for (const table of tables) {
    await db.schema
      .alterTable(table)
      .dropColumn('scope')
      .dropColumn('metadata_page_id')
      .execute();
  }
  await db.schema
    .alterTable('base_properties')
    .addPrimaryKeyConstraint('base_properties_pkey', ['page_id', 'id'])
    .execute();
  await sql`ALTER TABLE base_properties REPLICA IDENTITY DEFAULT`.execute(db);
  await db.schema.dropType('base_property_scope').execute();
}
