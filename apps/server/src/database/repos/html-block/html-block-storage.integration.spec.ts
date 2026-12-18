import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import { up } from '../../migrations/20261210T223016-html-blocks';
import type { DbInterface } from '../../types/db.interface';
import { HtmlBlockRepo } from './html-block.repo';

const databaseUrl = process.env.HTML_BLOCK_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'HTML block storage in PostgreSQL',
  () => {
    const workspaceId = randomUUID();
    const pageId = randomUUID();
    const content = '<p>Original</p>';
    async function fixture() {
      const db = new Kysely<DbInterface>({
        dialect: new PostgresJSDialect({
          postgres: postgres(databaseUrl, { max: 1 }),
        }),
        plugins: [new CamelCasePlugin()],
      });
      const tx = await db.startTransaction().execute();
      const close = async () => {
        await tx.rollback().execute();
        await db.destroy();
      };
      try {
        const schema = sql.id('html_test_' + randomUUID());
        await sql`CREATE SCHEMA ${schema}`.execute(tx);
        await sql`SET LOCAL search_path TO ${schema}`.execute(tx);
        await sql`CREATE FUNCTION gen_uuid_v7() RETURNS uuid AS 'SELECT gen_random_uuid()' LANGUAGE sql`.execute(
          tx,
        );
        await sql`CREATE TABLE workspaces (id uuid PRIMARY KEY)`.execute(tx);
        await sql`CREATE TABLE users (id uuid PRIMARY KEY)`.execute(tx);
        await sql`CREATE TABLE pages (id uuid PRIMARY KEY)`.execute(tx);
        await sql`CREATE TABLE templates (id uuid PRIMARY KEY)`.execute(tx);
        await up(tx);
        await sql`INSERT INTO workspaces VALUES (${workspaceId})`.execute(tx);
        await sql`INSERT INTO pages VALUES (${pageId})`.execute(tx);
        return { tx, close, repo: new HtmlBlockRepo(tx) };
      } catch (error) {
        await close();
        throw error;
      }
    }

    it('overwrites one row and refuses stale or foreign writes', async () => {
      const { tx, close, repo } = await fixture();
      try {
        const saved = await repo.insert({ workspaceId, pageId, content }, tx);
        const edit = { ...saved, workspaceId, content: 'edited' };
        expect(saved.revision).toBe(1);
        expect(
          await repo.updateContent({ ...edit, workspaceId: randomUUID() }, tx),
        ).toBeUndefined();
        expect(
          await repo.updateContent({ ...edit, pageId: randomUUID() }, tx),
        ).toBeUndefined();
        expect(await repo.updateContent(edit, tx)).toMatchObject({
          id: saved.id,
          revision: 2,
        });
        expect(
          await repo.updateContent({ ...edit, content: 'stale' }, tx),
        ).toBeUndefined();
        const rows = await tx.selectFrom('htmlBlocks').selectAll().execute();
        expect(rows).toEqual([
          expect.objectContaining({
            id: saved.id,
            content: 'edited',
            revision: 2,
          }),
        ]);
      } finally {
        await close();
      }
    });

    it('keeps copies independent and removes rows with their page or template', async () => {
      const { tx, close, repo } = await fixture();
      try {
        const templateId = randomUUID();
        await sql`INSERT INTO templates VALUES (${templateId})`.execute(tx);
        const original = await repo.insert(
          { workspaceId, templateId, content },
          tx,
        );
        const copy = await repo.insert({ workspaceId, pageId, content }, tx);
        await repo.updateContent(
          { ...original, workspaceId, content: 'changed' },
          tx,
        );
        expect((await repo.findById(copy.id, workspaceId))?.content).toBe(
          content,
        );
        await sql`DELETE FROM pages WHERE id = ${pageId}`.execute(tx);
        expect(await repo.findById(copy.id, workspaceId)).toBeUndefined();
        expect((await repo.findById(original.id, workspaceId))?.content).toBe(
          'changed',
        );
        await sql`DELETE FROM templates WHERE id = ${templateId}`.execute(tx);
        expect(await repo.findById(original.id, workspaceId)).toBeUndefined();
      } finally {
        await close();
      }
    });
  },
);
