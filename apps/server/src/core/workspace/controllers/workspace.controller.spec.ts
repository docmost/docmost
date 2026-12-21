import { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerException,
  ThrottlerStorageService,
} from '@nestjs/throttler';
import { WorkspaceController } from './workspace.controller';
import { UserThrottlerGuard } from '../../../integrations/throttle/user-throttler.guard';
import {
  INVITE_CREATE_THROTTLER,
  INVITE_RESEND_THROTTLER,
} from '../../../integrations/throttle/throttler-names';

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
  async function request(handler: Function, userId: string) {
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
