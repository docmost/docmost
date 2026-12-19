import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('page_history')
    .addColumn('attributions', 'jsonb')
    .execute();
  await db.schema
    .createTable('page_history_pending')
    .addColumn('page_id', 'uuid', (col) =>
      col.primaryKey().references('pages.id').onDelete('cascade'),
    )
    .addColumn('attributions', 'jsonb', (col) => col.notNull())
    .addColumn('page_created_at', 'timestamptz', (col) => col.notNull())
    // The recovery cursor round-trips through a JavaScript Date.
    .addColumn('updated_at', sql`timestamptz(3)`, (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex('page_history_pending_recovery_idx')
    .on('page_history_pending')
    .columns(['updated_at', 'page_id'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('page_history_pending').execute();
  await db.schema
    .alterTable('page_history')
    .dropColumn('attributions')
    .execute();
}
