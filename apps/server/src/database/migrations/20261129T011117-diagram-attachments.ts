import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('attachments')
    .addColumn('diagram_type', 'text', (col) =>
      col.check(sql`diagram_type IN ('drawio', 'excalidraw')`),
    )
    .addColumn('diagram_id', 'uuid')
    .addColumn('diagram_version', 'integer')
    .addColumn('diagram_publish_id', 'uuid')
    .execute();

  await db.schema
    .createIndex('attachments_diagram_publish_id_idx')
    .unique()
    .on('attachments')
    .column('diagram_publish_id')
    .where('diagram_publish_id', 'is not', null)
    .execute();

  await db.schema
    .createIndex('attachments_diagram_id_version_idx')
    .unique()
    .on('attachments')
    .columns(['diagram_id', 'diagram_version'])
    .where('diagram_id', 'is not', null)
    .execute();

  await db.schema
    .createTable('diagram_version_counters')
    .addColumn('diagram_id', 'uuid', (col) => col.primaryKey())
    .addColumn('last_version', 'integer', (col) => col.notNull())
    .addColumn('page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('cascade'),
    )
    .addColumn('template_id', 'uuid', (col) =>
      col.references('templates.id').onDelete('cascade'),
    )
    .execute();
  await db.schema
    .createIndex('diagram_version_counters_page_idx')
    .on('diagram_version_counters')
    .column('page_id')
    .where('page_id', 'is not', null)
    .execute();
  await db.schema
    .createIndex('diagram_version_counters_template_idx')
    .on('diagram_version_counters')
    .column('template_id')
    .where('template_id', 'is not', null)
    .execute();

  await db.schema
    .createTable('deleted_diagram_revisions')
    .addColumn('attachment_id', 'uuid', (col) => col.primaryKey())
    .addColumn('diagram_id', 'uuid', (col) =>
      col
        .notNull()
        .references('diagram_version_counters.diagram_id')
        .onDelete('cascade'),
    )
    .execute();
  await db.schema
    .createIndex('deleted_diagram_revisions_diagram_id_idx')
    .on('deleted_diagram_revisions')
    .column('diagram_id')
    .execute();

  await sql`
    CREATE FUNCTION assign_diagram_version() RETURNS trigger AS $$
    BEGIN
      IF NEW.diagram_id IS NULL THEN
        NEW.diagram_version := 1;
      ELSE
        INSERT INTO diagram_version_counters (diagram_id, page_id, template_id, last_version)
        VALUES (NEW.diagram_id, NEW.page_id, NEW.template_id, 2)
        ON CONFLICT (diagram_id) DO UPDATE
          SET last_version = diagram_version_counters.last_version + 1
        RETURNING last_version INTO NEW.diagram_version;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `.execute(db);
  await sql`
    CREATE TRIGGER assign_diagram_version BEFORE INSERT ON attachments
    FOR EACH ROW WHEN (NEW.diagram_type IS NOT NULL)
    EXECUTE FUNCTION assign_diagram_version()
  `.execute(db);

  await db.schema
    .createTable('diagram_drafts')
    .addColumn('id', 'uuid', (col) => col.primaryKey())
    .addColumn('draft_key', 'text', (col) => col.notNull())
    .addColumn('base_attachment_id', 'uuid')
    .addColumn('publish_id', 'uuid')
    .addColumn('active', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  await db.schema
    .createIndex('diagram_drafts_active_key_idx')
    .unique()
    .on('diagram_drafts')
    .column('draft_key')
    .where(sql.ref('active'), '=', true)
    .execute();
  await db.schema
    .createIndex('diagram_drafts_updated_at_idx')
    .on('diagram_drafts')
    .column('updated_at')
    .execute();

  // Backfill diagrams saved under the default filenames.
  await db
    .updateTable('attachments')
    .set({
      diagram_type: sql`split_part(file_name, '.', 2)`,
      diagram_version: 1,
    })
    .where('file_name', 'in', ['diagram.drawio.svg', 'diagram.excalidraw.svg'])
    .where('type', '=', 'file')
    .where(sql<string>`lower(file_ext)`, '=', '.svg')
    .where('deleted_at', 'is', null)
    .where('ai_chat_id', 'is', null)
    .where(sql<number>`num_nonnulls(page_id, template_id)`, '=', 1)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('diagram_drafts').execute();
  await sql`DROP TRIGGER assign_diagram_version ON attachments`.execute(db);
  await sql`DROP FUNCTION assign_diagram_version()`.execute(db);
  await db.schema.dropTable('deleted_diagram_revisions').execute();
  await db.schema.dropTable('diagram_version_counters').execute();
  await db.schema
    .alterTable('attachments')
    .dropColumn('diagram_publish_id')
    .dropColumn('diagram_version')
    .dropColumn('diagram_id')
    .dropColumn('diagram_type')
    .execute();
}
