import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { WorkspaceController } from './workspace.controller';
import WorkspaceAbilityFactory from '../../casl/abilities/workspace-ability.factory';
import { UserRole } from '../../../common/helpers/types/permission';
import { UserThrottlerGuard } from '../../../integrations/throttle/user-throttler.guard';
import {
  INVITE_CREATE_THROTTLER,
  INVITE_RESEND_THROTTLER,
} from '../../../integrations/throttle/throttler-names';

describe('WorkspaceController analytics retention', () => {
  function setup() {
    const update = jest.fn().mockResolvedValue({ id: 'ws' });
    const controller = new WorkspaceController(
      { update } as any,
      null,
      new WorkspaceAbilityFactory(),
      null,
      null,
      null,
    );
    const save = (role: UserRole, data: object) =>
      controller.updateWorkspace(
        null,
        data as any,
        { role } as any,
        { id: 'ws' } as any,
      );
    return { save, update };
  }

  it.each([UserRole.ADMIN, UserRole.MEMBER])(
    'rejects retention changes by %s',
    async (role) => {
      const { save, update } = setup();
      await expect(
        save(role, {
          pageAnalyticsAccess: 'admins',
          analyticsRetentionDays: 30,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(save(role, { analyticsRetentionDays: null })).rejects.toThrow(
        ForbiddenException,
      );
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('allows owners to set retention and admins to change other analytics settings', async () => {
    const { save, update } = setup();
    await save(UserRole.OWNER, { analyticsRetentionDays: 45 });
    await save(UserRole.ADMIN, { pageAnalyticsAccess: 'admins' });
    expect(update).toHaveBeenCalledWith('ws', { analyticsRetentionDays: 45 });
    expect(update).toHaveBeenCalledWith('ws', {
      pageAnalyticsAccess: 'admins',
    });
  });
});

describe('WorkspaceController invite throttling', () => {
  let storage: ThrottlerStorageService;
  let guard: UserThrottlerGuard;

  beforeEach(async () => {
    storage = new ThrottlerStorageService();
    guard = new UserThrottlerGuard(
      {
        throttlers: [
          { name: INVITE_CREATE_THROTTLER, ttl: 60_000, limit: 5 },
          { name: INVITE_RESEND_THROTTLER, ttl: 60_000, limit: 5 },
        ],
      },
      storage,
      new Reflector(),
    );
    await guard.onModuleInit();
  });

  afterEach(() => storage.onApplicationShutdown());

  // Runs the throttler only when the route binds it, as Nest would.
  async function request(
    handler: WorkspaceController['inviteUser' | 'resendInvite'],
    userId: string,
  ) {
    const guards = [
      ...(Reflect.getMetadata(GUARDS_METADATA, WorkspaceController) ?? []),
      ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? []),
    ];
    if (!guards.includes(UserThrottlerGuard)) return true;

    const req = { ip: '10.0.0.1', headers: {}, user: { user: { id: userId } } };
    const res = { header: jest.fn() };
    return guard.canActivate({
      getHandler: () => handler,
      getClass: () => WorkspaceController,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext);
  }

  it.each(['inviteUser', 'resendInvite'] as const)(
    'allows 5 %s calls per user per minute and rejects the 6th',
    async (route) => {
      const handler = WorkspaceController.prototype[route];
      for (let i = 0; i < 5; i++) {
        await expect(request(handler, 'user_1')).resolves.toBe(true);
      }
      await expect(request(handler, 'user_1')).rejects.toThrow(
        ThrottlerException,
      );
    },
  );

  it('counts each user separately', async () => {
    const handler = WorkspaceController.prototype.inviteUser;
    for (let i = 0; i < 5; i++) {
      await request(handler, 'user_1');
    }

    await expect(request(handler, 'user_2')).resolves.toBe(true);
    await expect(request(handler, 'user_1')).rejects.toThrow(
      ThrottlerException,
    );
  });
});
