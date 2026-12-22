import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { CamelCasePlugin, Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import type { DbInterface } from '@docmost/db/types/db.interface';
import { UpdateWorkspaceDto } from '../dto/update-workspace.dto';
import { WorkspaceService } from './workspace.service';

const databaseUrl = process.env.WORKSPACE_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('workspace MCP tools', () => {
  it('preserves both changes when admins save different tools concurrently', async () => {
    const id = randomUUID();
    const pg = postgres(databaseUrl, { connection: { application_name: id } });
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({ postgres: pg }),
      plugins: [new CamelCasePlugin()],
    });
    const workspaceRepo = new WorkspaceRepo(db);
    const auditService = { log: jest.fn() };
    const service = Object.assign(Object.create(WorkspaceService.prototype), {
      db,
      workspaceRepo,
      auditService,
      licenseCheckService: { hasFeature: () => true },
      environmentService: { isBetaPublicSpaces: () => false },
    }) as WorkspaceService;
    const initial = ['get_page', 'create_page', 'edit_page'];
    let saves: Promise<PromiseSettledResult<unknown>[]>;

    try {
      await db
        .insertInto('workspaces')
        .values({
          id,
          name: 'MCP tool settings',
          settings: { ai: { mcp: true, mcpTools: initial } },
        })
        .execute();

      const disable = (name: string) => {
        const dto = new UpdateWorkspaceDto();
        dto.mcpToolChanges = { [name]: false };
        return service.update(id, dto);
      };

      // Hold the workspace row until both saves are waiting for it.
      await db.transaction().execute(async (trx) => {
        await sql`SELECT id FROM workspaces WHERE id = ${id} FOR UPDATE`.execute(
          trx,
        );
        saves = Promise.allSettled([
          disable('create_page'),
          disable('edit_page'),
        ]);
        const deadline = Date.now() + 3_000;
        while (Date.now() < deadline) {
          const [{ waiting }] = await pg`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE application_name = ${id} AND wait_event_type = 'Lock'
          `;
          if (waiting === 2) return;
          await delay(10);
        }
        throw new Error(
          'Timed out waiting for both saves to block on the workspace',
        );
      });
      for (const save of await saves) {
        if (save.status === 'rejected') throw save.reason;
      }

      expect((await workspaceRepo.findById(id)).settings).toEqual({
        ai: { mcp: true, mcpTools: ['get_page'] },
      });

      // Audits are emitted after commit and can arrive in either order.
      const changes = auditService.log.mock.calls.map(
        ([entry]) => entry.changes,
      );
      expect(changes).toHaveLength(2);
      const first = changes.find((c) => c.before.mcpTools.length === 3);
      const second = changes.find((c) => c.before.mcpTools.length === 2);
      expect(first.before.mcpTools).toEqual(initial);
      expect(second.before.mcpTools).toEqual(first.after.mcpTools);
      expect(second.after.mcpTools).toEqual(['get_page']);
    } finally {
      await saves;
      await db
        .deleteFrom('workspaces')
        .where('id', '=', id)
        .execute()
        .finally(() => db.destroy());
    }
  });
});
