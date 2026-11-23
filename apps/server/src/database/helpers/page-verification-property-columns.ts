import { type Kysely, sql } from 'kysely';

export async function addPageVerificationPropertyColumns(db: Kysely<any>) {
  await sql`ALTER TABLE page_verifications
    ADD COLUMN IF NOT EXISTS verified_properties jsonb,
    ADD COLUMN IF NOT EXISTS rejected_properties jsonb`.execute(db);
}

export async function dropPageVerificationPropertyColumns(db: Kysely<any>) {
  await sql`ALTER TABLE page_verifications
    DROP COLUMN IF EXISTS verified_properties,
    DROP COLUMN IF EXISTS rejected_properties`.execute(db);
}
