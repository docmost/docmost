import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('page_visits')
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('visited_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`statement_timestamp()`),
    )
    .addPrimaryKeyConstraint('page_visits_pkey', ['user_id', 'page_id'])
    .execute();

  await db.schema
    .createIndex('idx_page_visits_page_id')
    .on('page_visits')
    .column('page_id')
    .execute();

  await db.schema
    .createIndex('idx_page_visits_visited_at')
    .on('page_visits')
    .column('visited_at')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('page_visits').execute();
}
