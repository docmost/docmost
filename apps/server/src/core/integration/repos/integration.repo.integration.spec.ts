import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import type { DbInterface } from '@docmost/db/types/db.interface';
import { IntegrationRegistry } from '../registry/integration-registry';
import { IntegrationConnectionRepo } from './integration-connection.repo';
import { IntegrationRepo } from './integration.repo';

const databaseUrl = process.env.TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'Slack installations in PostgreSQL',
  () => {
    let db: Kysely<DbInterface>;
    let repo: IntegrationRepo;
    const workspaces = [randomUUID(), randomUUID()];

    beforeAll(async () => {
      db = new Kysely<DbInterface>({
        dialect: new PostgresJSDialect({
          postgres: postgres(databaseUrl, { max: 2 }),
        }),
        plugins: [new CamelCasePlugin()],
      });
      repo = new IntegrationRepo(db as any, new IntegrationRegistry());
      await db
        .insertInto('workspaces')
        .values(workspaces.map((id) => ({ id, name: id })))
        .execute();
    });

    afterEach(async () => {
      await db
        .deleteFrom('integrations')
        .where('workspaceId', 'in', workspaces)
        .execute();
    });

    afterAll(async () => {
      await db.deleteFrom('workspaces').where('id', 'in', workspaces).execute();
      await db.destroy();
    });

    it('allows only one live owner when installs claim the same team concurrently', async () => {
      const team = randomUUID();
      const claim = (workspaceId: string) =>
        db.transaction().execute(async (trx) => {
          const row = await repo.insertOrRestore(
            { workspaceId, type: 'slack' },
            trx,
          );
          return repo.update(row.id, { settings: { slackTeamId: team } }, trx);
        });

      const results = await Promise.allSettled(workspaces.map(claim));
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected')).toMatchObject({
        reason: {
          code: '23505',
          constraint_name: 'uq_integrations_slack_team',
        },
      });
      const owner = await repo.findByTypeAndSettingsField(
        'slack',
        'slackTeamId',
        team,
      );
      const other = workspaces.find((id) => id !== owner.workspaceId);
      expect(await repo.findByWorkspaceAndType(other, 'slack')).toBeUndefined();
      await repo.softDelete(owner.id);
      expect((await claim(other)).workspaceId).toBe(other);
    });

    it('rejects an ambiguous settings lookup instead of routing to the first match', async () => {
      const teamName = randomUUID();
      for (const workspaceId of workspaces) {
        await repo.insertOrRestore({
          type: 'slack',
          workspaceId,
          settings: { slackTeamId: randomUUID(), slackTeamName: teamName },
        });
      }
      expect(
        await repo.findByTypeAndSettingsField('slack', 'slackTeamName', teamName),
      ).toBeUndefined();
    });

    it('requires a fresh link to reactivate an invalidated Slack identity', async () => {
      const links = new IntegrationConnectionRepo(
        db as any,
        new IntegrationRegistry(),
      );
      const workspaceId = workspaces[0];
      const userId = randomUUID();
      await db
        .insertInto('users')
        .values({
          id: userId,
          workspaceId,
          name: 'Member',
          email: userId + '@example.com',
        })
        .execute();
      const integration = await repo.insertOrRestore({
        workspaceId,
        type: 'slack',
      });
      const input = {
        userId,
        workspaceId,
        integrationId: integration.id,
        providerUserId: 'U1',
        metadata: {},
      };
      const link = await links.upsertUserLink(input);
      await links.invalidate(link.id);
      expect((await links.findById(link.id)).invalidatedAt).toBeTruthy();
      const reconnected = await links.upsertUserLink(input);
      expect(reconnected.invalidatedAt).toBeNull();
    });

    it('never replaces an active installation and gives a reinstall a new ID', async () => {
      const input = { workspaceId: workspaces[0], type: 'slack' };
      const original = await repo.insertOrRestore(input);
      await expect(repo.insertOrRestore(input)).rejects.toThrow();
      await repo.softDelete(original.id);
      const replacement = await repo.insertOrRestore(input);
      expect(replacement.id).not.toBe(original.id);
      await repo.softDelete(original.id);
      expect(await repo.findById(replacement.id)).toBeDefined();
    });
  },
);
