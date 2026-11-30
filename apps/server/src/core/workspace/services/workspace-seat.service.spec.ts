import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { WorkspaceSeatService } from './workspace-seat.service';

function buildService(opts: { limit: number | null; active: number; live: number; licenseKey?: string }) {
  const queries: CompiledQuery[] = [];
  const driver = new DummyDriver();
  driver.acquireConnection = async () =>
    ({
      executeQuery: async () => ({ rows: [{ count: String(opts.live) }] }),
      streamQuery: async function* () {},
    }) as any;
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    plugins: [new CamelCasePlugin()],
    log: (event) => {
      if (event.level === 'query') queries.push(event.query);
    },
  });
  const workspaceRepo = {
    findLicenseKeyById: jest.fn().mockResolvedValue('licenseKey' in opts ? opts.licenseKey : 'stored-key'),
    getActiveUserCount: jest.fn().mockResolvedValue(opts.active),
  };
  const licenseCheckService = {
    getHardSeatLimit: jest.fn().mockReturnValue(opts.limit),
    refreshSeatUsage: jest.fn().mockResolvedValue(undefined),
  };
  const service = new WorkspaceSeatService(workspaceRepo as any, licenseCheckService as any, db as any);
  return { service, queries, workspaceRepo, licenseCheckService };
}

const ADMIN_MESSAGE =
  'Your Starter license has 5 seats and 4 are in use, including pending invitations. Deactivate a member or revoke an invitation to free a seat.';
const INVITEE_MESSAGE = 'This workspace has no free seats. Contact your workspace admin.';

describe('WorkspaceSeatService', () => {
  it('reads the license key from the workspace row', async () => {
    const { service, workspaceRepo, licenseCheckService } = buildService({ limit: null, active: 0, live: 0 });
    await service.assertSeatsAvailable('ws_1', 1);
    expect(workspaceRepo.findLicenseKeyById).toHaveBeenCalledWith('ws_1');
    expect(licenseCheckService.getHardSeatLimit).toHaveBeenCalledWith('stored-key');
  });

  it('counts nothing when the license has no hard limit', async () => {
    const { service, queries, workspaceRepo } = buildService({ limit: null, active: 50, live: 9 });
    await expect(service.assertSeatsAvailable('ws_1', 3)).resolves.toBeUndefined();
    await expect(service.assertSeatForNewMember('ws_1', false)).resolves.toBeUndefined();
    expect(workspaceRepo.getActiveUserCount).not.toHaveBeenCalled();
    expect(queries).toHaveLength(0);
  });

  it('counts only invitations that have not expired', async () => {
    const { service, queries } = buildService({ limit: 5, active: 1, live: 1 });
    await service.assertSeatsAvailable('ws_1', 1);
    expect(queries[0].sql).toBe(
      'select count(*) as "count" from "workspace_invitations" where "workspace_id" = $1 and "expires_at" > $2',
    );
    expect(queries[0].parameters[1]).toBeInstanceOf(Date);
  });

  it('allows adding people up to the limit, counting pending invitations', async () => {
    const { service } = buildService({ limit: 5, active: 3, live: 1 });
    await expect(service.assertSeatsAvailable('ws_1', 1)).resolves.toBeUndefined();
  });

  it('refuses to go past the limit with the admin message', async () => {
    const { service } = buildService({ limit: 5, active: 3, live: 1 });
    await expect(service.assertSeatsAvailable('ws_1', 2)).rejects.toThrow(ADMIN_MESSAGE);
  });

  it('says "is" when one seat is in use', async () => {
    const { service } = buildService({ limit: 5, active: 1, live: 0 });
    await expect(service.assertSeatsAvailable('ws_1', 5)).rejects.toThrow(
      'Your Starter license has 5 seats and 1 is in use, including pending invitations. Deactivate a member or revoke an invitation to free a seat.',
    );
  });

  it('lets an invitee join while active members are below the limit, even with too many pending invitations', async () => {
    const { service } = buildService({ limit: 5, active: 4, live: 3 });
    await expect(service.assertSeatForNewMember('ws_1', true)).resolves.toBeUndefined();
  });

  it('refuses an invitee when every seat holds an active member', async () => {
    const { service } = buildService({ limit: 5, active: 5, live: 0 });
    await expect(service.assertSeatForNewMember('ws_1', true)).rejects.toThrow(INVITEE_MESSAGE);
  });

  it('refuses a sign-up without an invitation when pending invitations hold the last seats', async () => {
    const { service } = buildService({ limit: 5, active: 4, live: 1 });
    await expect(service.assertSeatForNewMember('ws_1', false)).rejects.toThrow(INVITEE_MESSAGE);
  });

  it('recounts seat usage for the workspace license key', async () => {
    const { service, licenseCheckService } = buildService({ limit: 5, active: 4, live: 0 });
    await service.refreshSeatUsage('ws_1');
    expect(licenseCheckService.refreshSeatUsage).toHaveBeenCalledWith('stored-key');
  });

  it('skips the recount when the workspace has no license key', async () => {
    const { service, licenseCheckService } = buildService({ limit: 5, active: 4, live: 0, licenseKey: undefined });
    await service.refreshSeatUsage('ws_1');
    expect(licenseCheckService.refreshSeatUsage).not.toHaveBeenCalled();
  });
});
