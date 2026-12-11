import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('page_properties')
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('id', 'varchar', (col) => col.notNull())
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('name', 'varchar', (col) => col.notNull())
    .addColumn('type', 'varchar', (col) => col.notNull())
    .addColumn('type_options', 'jsonb')
    .addColumn('position', 'varchar', (col) => col.notNull())
    .addColumn('value', 'jsonb')
    .addColumn('schema_version', 'integer', (col) => col.notNull().defaultTo(1))
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addPrimaryKeyConstraint('page_properties_pkey', ['page_id', 'id'])
    .execute();

  await sql`CREATE UNIQUE INDEX page_properties_page_name_unique
    ON page_properties (page_id, lower(trim(name)))`.execute(db);
  await sql`CREATE INDEX idx_page_properties_workspace_field
    ON page_properties (workspace_id, lower(trim(name)), type, page_id)`.execute(
    db,
  );

  await db.schema
    .alterTable('page_verifications')
    .addColumn('verified_properties', 'jsonb', (col) =>
      col.notNull().defaultTo(sql`'[]'::jsonb`),
    )
    .addColumn('rejected_properties', 'jsonb', (col) =>
      col.notNull().defaultTo(sql`'[]'::jsonb`),
    )
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('page_verifications')
    .dropColumn('verified_properties')
    .dropColumn('rejected_properties')
    .execute();
  await db.schema.dropTable('page_properties').execute();
}
