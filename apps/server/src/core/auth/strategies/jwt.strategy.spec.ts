import { UnauthorizedException } from '@nestjs/common';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { JwtPayload } from '../dto/jwt-payload';
import { JwtStrategy } from './jwt.strategy';

describe('interactive workspace resolution', () => {
  const payload: JwtPayload = {
    type: 'access',
    sub: 'user',
    email: 'user@example.com',
    workspaceId: 'workspace',
    sessionId: 'session',
  };

  function setup() {
    const repo = new WorkspaceRepo(null);
    const load = jest
      .spyOn(repo, 'findById')
      .mockResolvedValue({ id: 'workspace' } as any);
    const session = jest
      .fn()
      .mockResolvedValue({ userId: 'user', workspaceId: 'workspace' });
    const strategy = new JwtStrategy(
      { findById: async () => ({ id: 'user' }) } as any,
      repo,
      { findActiveById: session } as any,
      { trackActivity: jest.fn() } as any,
      { getAppSecret: () => 'fixture' } as any,
      null,
    );
    return { strategy, load, session };
  }

  it('reuses only the usual workspace fields and still validates the session', async () => {
    const { strategy, load, session } = setup();
    const workspace = {
      id: 'workspace',
      name: 'Example',
      licenseKey: 'private',
    };
    const raw = { workspaceId: workspace.id, workspace };
    const result = await strategy.validate({ raw }, payload);
    expect(load).not.toHaveBeenCalled();
    expect(result.workspace.name).toBe('Example');
    expect(result.workspace).not.toHaveProperty('licenseKey');
    expect(raw.workspace.licenseKey).toBe('private');
    session.mockResolvedValueOnce(null);
    await expect(strategy.validate({ raw }, payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('looks up missing workspaces and rejects a mismatched request', async () => {
    const { strategy, load } = setup();
    await strategy.validate({ raw: {} }, payload);
    expect(load).toHaveBeenCalledWith('workspace');
    const raw = { workspaceId: 'other', workspace: { id: 'other' } };
    await expect(strategy.validate({ raw }, payload)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(load).toHaveBeenCalledTimes(1);
  });
});
