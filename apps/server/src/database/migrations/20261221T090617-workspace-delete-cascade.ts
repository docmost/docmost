import { Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('space_members')
    .dropConstraint('space_members_added_by_id_fkey')
    .execute();

  await db.schema
    .alterTable('space_members')
    .addForeignKeyConstraint(
      'space_members_added_by_id_fkey',
      ['added_by_id'],
      'users',
      ['id'],
    )
    .onDelete('set null')
    .execute();

  await db.schema
    .alterTable('comments')
    .dropConstraint('comments_workspace_id_fkey')
    .execute();

  await db.schema
    .alterTable('comments')
    .addForeignKeyConstraint(
      'comments_workspace_id_fkey',
      ['workspace_id'],
      'workspaces',
      ['id'],
    )
    .onDelete('cascade')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('comments')
    .dropConstraint('comments_workspace_id_fkey')
    .execute();

  await db.schema
    .alterTable('comments')
    .addForeignKeyConstraint(
      'comments_workspace_id_fkey',
      ['workspace_id'],
      'workspaces',
      ['id'],
    )
    .execute();

  await db.schema
    .alterTable('space_members')
    .dropConstraint('space_members_added_by_id_fkey')
    .execute();

  await db.schema
    .alterTable('space_members')
    .addForeignKeyConstraint(
      'space_members_added_by_id_fkey',
      ['added_by_id'],
      'users',
      ['id'],
    )
    .execute();
}
