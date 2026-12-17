import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE INDEX IF NOT EXISTS idx_spaces_analytics_disabled
    ON spaces (workspace_id, id)
    WHERE settings @> '{"analytics":{"disabled":true}}'::jsonb
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .dropIndex('idx_spaces_analytics_disabled')
    .ifExists()
    .execute();
}
