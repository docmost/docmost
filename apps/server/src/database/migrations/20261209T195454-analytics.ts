import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('page_views')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('space_id', 'uuid', (col) => col.notNull())
    .addColumn('page_id', 'uuid', (col) => col.notNull())
    .addColumn('user_id', 'uuid')
    .addColumn('visitor_id', 'uuid', (col) => col.notNull())
    .addColumn('type', 'varchar', (col) => col.notNull().defaultTo('view'))
    .addColumn('source', 'varchar', (col) => col.notNull().defaultTo('app'))
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_page_views_workspace_created')
    .ifNotExists()
    .on('page_views')
    .columns(['workspace_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('idx_page_views_space_created')
    .ifNotExists()
    .on('page_views')
    .columns(['space_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('idx_page_views_page_created')
    .ifNotExists()
    .on('page_views')
    .columns(['page_id', 'created_at'])
    .execute();

  await db.schema
    .createTable('search_queries')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid')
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
    .ifNotExists()
    .on('search_queries')
    .columns(['workspace_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('search_queries').ifExists().execute();
  await db.schema.dropTable('page_views').ifExists().execute();
}
