import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE UNIQUE INDEX uq_integrations_slack_team
      ON integrations ((settings->>'slackTeamId'))
      WHERE type = 'slack' AND deleted_at IS NULL
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex('uq_integrations_slack_team').execute();
}
