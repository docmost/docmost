import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('pages')
    .addColumn('pending_history_attributions', 'jsonb')
    .execute();
  await db.schema
    .alterTable('page_history')
    .addColumn('attributions', 'jsonb')
    .execute();
  await db.schema
    .createIndex('pages_pending_history_idx')
    .on('pages')
    .columns(['updated_at', 'id'])
    .where(sql.ref('pending_history_attributions'), 'is not', null)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex('pages_pending_history_idx').execute();
  await db.schema
    .alterTable('page_history')
    .dropColumn('attributions')
    .execute();
  await db.schema
    .alterTable('pages')
    .dropColumn('pending_history_attributions')
    .execute();
}
