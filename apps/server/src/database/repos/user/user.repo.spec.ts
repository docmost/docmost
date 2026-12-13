import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { WorkspaceUserListStatus } from '../../../core/workspace/workspace.constants';
import { UserRepo } from './user.repo';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventName } from '../../../common/events/event.contants';
import { executeTx } from '@docmost/db/utils';

function buildRepo() {
  const queries: CompiledQuery[] = [];
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    plugins: [new CamelCasePlugin()],
    log: (event) => {
      if (event.level === 'query') queries.push(event.query);
    },
  });
  const events = new EventEmitter2();
  return { repo: new UserRepo(db as any, events), queries, db, events };
}

describe('user profile cache invalidation', () => {
  it('only publishes committed changes to display fields', async () => {
    const { repo, db, events } = buildRepo();
    const changed = jest.fn();
    events.on(EventName.USER_PROFILE_CHANGED, changed);
    await repo.updateUser({ locale: 'en-US' }, 'u', 'w');
    await expect(
      executeTx(db as any, async (trx) => {
        await repo.updateUser({ name: 'Rolled back' }, 'u', 'w', trx);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    await executeTx(db as any, async (trx) => {
      await repo.updateUser({ avatarUrl: null }, 'u', 'w', trx);
      expect(changed).not.toHaveBeenCalled();
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith({ workspaceId: 'w', userId: 'u' });
  });
});

describe('UserRepo getUsersPaginated status', () => {
  const listSql = async (status?: WorkspaceUserListStatus) => {
    const { repo, queries } = buildRepo();
    await repo.getUsersPaginated(
      'ws-1',
      Object.assign(new PaginationOptions(), { limit: 20 }),
      { status },
    );
    return queries[0].sql;
  };

  it('lists active users by default', async () => {
    const sql = await listSql();
    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"deactivated_at" is null');
  });

  it('lists active users for active', async () => {
    const sql = await listSql('active');
    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"deactivated_at" is null');
  });

  it('lists deactivated users that are not deleted', async () => {
    const sql = await listSql('deactivated');
    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"deactivated_at" is not null');
  });

  it('lists deleted users whether or not they were deactivated', async () => {
    const sql = await listSql('deleted');
    expect(sql).toContain('"deleted_at" is not null');
    expect(sql).not.toContain('"deactivated_at" is');
  });

  it('lists every user for all', async () => {
    const sql = await listSql('all');
    expect(sql).not.toContain('"deleted_at" is');
    expect(sql).not.toContain('"deactivated_at" is');
  });
});

describe('UserRepo timezone', () => {
  it('leaves timezone out of user lookups unless asked', async () => {
    const { repo, queries } = buildRepo();

    await repo.findById('u-1', 'ws-1');
    await repo.findById('u-1', 'ws-1', { includeTimezone: true });

    expect(queries[0].sql).not.toContain('"timezone"');
    expect(queries[1].sql).toContain('"timezone"');
  });

  it("returns the owner's timezone from their own settings updates", async () => {
    const { repo, queries } = buildRepo();

    await repo.updatePreference('u-1', 'fullPageWidth', true);
    await repo.updateNotificationSetting('u-1', 'page.updated', false);

    expect(queries[0].sql).toMatch(/returning .*"timezone"/);
    expect(queries[1].sql).toMatch(/returning .*"timezone"/);
  });

  it('shows join dates in the member list to admins only', async () => {
    const { repo, queries } = buildRepo();
    const pagination = Object.assign(new PaginationOptions(), { limit: 20 });

    await repo.getUsersPaginated('ws-1', pagination);
    await repo.getUsersPaginated('ws-1', pagination, { adminView: true });

    expect(queries[0].sql).not.toContain('"created_at"');
    expect(queries[1].sql).toContain('"created_at"');
  });

  it('leaves timezone and locale out of the member list', async () => {
    const { repo, queries } = buildRepo();
    const pagination = Object.assign(new PaginationOptions(), { limit: 20 });

    await repo.getUsersPaginated('ws-1', pagination);
    await repo.getUsersPaginated('ws-1', pagination, { adminView: true });

    for (const { sql } of queries) {
      expect(sql).not.toContain('"timezone"');
      expect(sql).not.toContain('"locale"');
    }
  });
});

describe('UserRepo findActiveNamesByIds', () => {
  it('reads names of active users in the workspace', async () => {
    const { repo, queries } = buildRepo();

    await repo.findActiveNamesByIds(['u-1', 'u-2'], 'ws-1');

    const { sql, parameters } = queries[0];
    expect(sql).toContain('select "id", "name" from "users"');
    expect(sql).toContain('"id" in ($1, $2)');
    expect(sql).toContain('"workspace_id" = $3');
    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"deactivated_at" is null');
    expect(parameters).toEqual(['u-1', 'u-2', 'ws-1']);
  });

  it('skips the query for an empty list', async () => {
    const { repo, queries } = buildRepo();

    expect(await repo.findActiveNamesByIds([], 'ws-1')).toEqual([]);
    expect(queries).toHaveLength(0);
  });
});
