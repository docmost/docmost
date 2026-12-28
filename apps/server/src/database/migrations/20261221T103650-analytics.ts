import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  const retentionDays = process.env.CLOUD?.toLowerCase() === 'true' ? 365 : 730;
  await db.schema
    .alterTable('workspaces')
    .addColumn('analytics_retention_days', 'int8', (col) =>
      col.defaultTo(retentionDays).check(sql`analytics_retention_days >= 30`),
    )
    .execute();

  await db.schema
    .createTable('page_views')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('space_id', 'uuid', (col) => col.notNull())
    .addColumn('page_id', 'uuid', (col) => col.notNull())
    .addColumn('user_id', 'uuid', (col) => col.notNull())
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_page_views_workspace_created')
    .on('page_views')
    .columns(['workspace_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('idx_page_views_space_created')
    .on('page_views')
    .columns(['space_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('idx_page_views_page_created')
    .on('page_views')
    .columns(['page_id', 'created_at'])
    .execute();

  await db.schema
    .createTable('search_queries')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid', (col) => col.notNull())
    .addColumn('space_id', 'uuid')
    .addColumn('query', 'varchar', (col) => col.notNull())
    .addColumn('result_count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('clicked_page_id', 'uuid')
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_search_queries_workspace_created')
    .on('search_queries')
    .columns(['workspace_id', 'created_at'])
    .execute();

  await sql`
    CREATE INDEX idx_spaces_analytics_disabled
    ON spaces (workspace_id, id)
    WHERE settings @> '{"analytics":{"disabled":true}}'::jsonb
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex('idx_spaces_analytics_disabled').execute();
  await db.schema.dropTable('search_queries').execute();
  await db.schema.dropTable('page_views').execute();
  await db.schema
    .alterTable('workspaces')
    .dropColumn('analytics_retention_days')
    .execute();
}
