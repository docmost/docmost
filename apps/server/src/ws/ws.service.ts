import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { Server, Socket } from 'socket.io';
import { validate as isValidUUID } from 'uuid';
import type { Page } from '@docmost/db/types/entity.types';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { UserSessionRepo } from '@docmost/db/repos/session/user-session.repo';
import { JwtPayload } from '../core/auth/dto/jwt-payload';
import { isUserDisabled } from '../common/helpers';
import { SpaceRole } from '../common/helpers/types/permission';
import {
  TREE_EVENTS,
  WS_SPACE_RESTRICTION_CACHE_PREFIX,
  WS_CACHE_TTL_MS,
  getSessionRoomName,
  getSpaceRoomName,
  getUserRoomName,
  toTreeEvent,
} from './ws.utils';
import { BaseRealtimeBridge } from './base-realtime.bridge';

@Injectable()
export class WsService {
  private readonly logger = new Logger(WsService.name);
  private server: Server;

  constructor(
    private readonly pagePermissionRepo: PagePermissionRepo,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly baseRealtime: BaseRealtimeBridge,
    private readonly userRepo: UserRepo,
    private readonly userSessionRepo: UserSessionRepo,
    private readonly pageRepo: PageRepo,
  ) {}

  setServer(server: Server): void {
    this.server = server;
  }

  async authorizeConnection(token: JwtPayload): Promise<string[]> {
    const [user, session, spaceIds] = await Promise.all([
      this.userRepo.findById(token.sub, token.workspaceId),
      token.sessionId
        ? this.userSessionRepo.findActiveById(token.sessionId)
        : undefined,
      this.spaceMemberRepo.getUserSpaceIds(token.sub),
    ]);

    if (!user || isUserDisabled(user)) {
      throw new UnauthorizedException();
    }

    if (
      token.sessionId &&
      (!session ||
        session.userId !== token.sub ||
        session.workspaceId !== token.workspaceId)
    ) {
      throw new UnauthorizedException();
    }

    return spaceIds;
  }

  async handleTreeEvent(client: Socket, data: any): Promise<void> {
    const room = getSpaceRoomName(data.spaceId);

    if (!client.rooms.has(room)) {
      return;
    }

    const userSpaceRoles = await this.spaceMemberRepo.getUserSpaceRoles(
      client.data.userId,
      data.spaceId,
    );
    const canPublish = userSpaceRoles?.some(
      ({ role }) => role === SpaceRole.ADMIN || role === SpaceRole.WRITER,
    );

    if (!canPublish) {
      return;
    }

    if (data.operation === 'refetchRootTreeNodeEvent') {
      client.broadcast.to(room).emit('message', {
        operation: data.operation,
        spaceId: data.spaceId,
      });
      return;
    }

    const pageId = this.extractPageId(data);
    if (!isValidUUID(pageId)) {
      return;
    }

    const page = await this.pageRepo.findById(pageId, {
      // everyone gets the same event, so restricted subpages don't count
      includeHasUnrestrictedChildren:
        data.operation === 'addTreeNode' || data.operation === 'moveTreeNode',
    });
    const isDelete = data.operation === 'deleteTreeNode';
    if (page?.spaceId !== data.spaceId || !!page.deletedAt !== isDelete) {
      return;
    }

    const event = toTreeEvent(data, page);
    const hasRestrictions = await this.spaceHasRestrictions(data.spaceId);
    if (!hasRestrictions) {
      client.broadcast.to(room).emit('message', event);
      return;
    }

    // also decides who receives the event, so never from the cache
    const { hasAnyRestriction, canEdit } =
      await this.pagePermissionRepo.canUserEditPage(
        client.data.userId,
        page.id,
        { skipCache: true },
      );
    if (!canEdit) {
      return;
    }

    if (!hasAnyRestriction) {
      client.broadcast.to(room).emit('message', event);
      return;
    }

    await this.broadcastToAuthorizedUsers(room, client.id, page.id, event);
  }

  async invalidateSpaceRestrictionCache(spaceId: string): Promise<void> {
    try {
      await this.cacheManager.del(
        `${WS_SPACE_RESTRICTION_CACHE_PREFIX}${spaceId}`,
      );
    } catch (err) {
      this.logger.error(
        { err },
        `Failed to invalidate space restriction cache for ${spaceId}`,
      );
    }
  }

  async emitPageEvent(
    spaceId: string,
    pageId: string,
    data: any,
  ): Promise<void> {
    try {
      const room = getSpaceRoomName(spaceId);

      const hasRestrictions = await this.spaceHasRestrictions(spaceId);
      if (!hasRestrictions) {
        this.server.to(room).emit('message', data);
        return;
      }

      const isRestricted =
        await this.pagePermissionRepo.hasRestrictedAncestor(pageId);
      if (!isRestricted) {
        this.server.to(room).emit('message', data);
        return;
      }

      await this.broadcastToAuthorizedUsers(room, null, pageId, data);
    } catch (err) {
      this.logger.warn({ err, pageId }, 'Could not notify page viewers');
    }
  }

  async emitPageEventToUsers(
    page: Pick<Page, 'id' | 'spaceId'>,
    userIds: string[],
    data: any,
  ): Promise<void> {
    if (userIds.length === 0) return;

    const members = await this.spaceMemberRepo.getUserIdsWithSpaceAccess(
      userIds,
      page.spaceId,
    );
    if (members.size === 0) return;

    const viewers = await this.pagePermissionRepo.getUserIdsWithPageAccess(
      page.id,
      [...members],
    );
    if (viewers.length === 0) return;

    this.server.to(viewers.map(getUserRoomName)).emit('message', data);
  }

  notifyAccessChanged(userIds: string[], spaceIds: string[]): void {
    const rooms = [
      ...userIds.map(getUserRoomName),
      ...spaceIds.map(getSpaceRoomName),
    ];
    // Clients recheck their own queries. A recipient may have just lost access.
    if (rooms.length === 0) return;
    try {
      this.server?.to(rooms).emit('message', { operation: 'accessChanged' });
    } catch (err) {
      this.logger.error({ err }, 'Failed to notify clients of access changes');
    }
  }

  disconnectUser(userId: string): void {
    this.server.in(getUserRoomName(userId)).disconnectSockets(true);
  }

  disconnectSession(sessionId: string): void {
    this.server.in(getSessionRoomName(sessionId)).disconnectSockets(true);
  }

  disconnectOtherSessions(userId: string, currentSessionId: string): void {
    this.server
      .in(getUserRoomName(userId))
      .except(getSessionRoomName(currentSessionId))
      .disconnectSockets(true);
  }

  async removeUsersWithoutSpaceAccess(
    userIds: string[],
    spaceIds: string[],
    opts?: { lostPageGrants: boolean },
  ): Promise<void> {
    if (userIds.length === 0) return;

    const affected = new Set(opts?.lostPageGrants ? userIds : []);
    for (const spaceId of spaceIds) {
      try {
        const usersWithAccess =
          await this.spaceMemberRepo.getUserIdsWithSpaceAccess(
            userIds,
            spaceId,
          );
        const revokedUserIds = userIds.filter(
          (id) => !usersWithAccess.has(id),
        );
        if (revokedUserIds.length === 0) continue;
        for (const id of revokedUserIds) affected.add(id);

        this.server
          .in(revokedUserIds.map((id) => getUserRoomName(id)))
          .socketsLeave(getSpaceRoomName(spaceId));
        await this.baseRealtime.removeUsersFromSpaceBases(
          revokedUserIds,
          spaceId,
        );
      } catch (err) {
        this.logger.error(
          { err },
          `Failed to remove revoked users from space ${spaceId} rooms`,
        );
      }
    }
    this.refreshUserNotifications([...affected]);
  }

  refreshUserNotifications(userIds: string[]): void {
    if (userIds.length === 0) return;
    try {
      this.server
        .to(userIds.map(getUserRoomName))
        .emit('notification', { refresh: true });
    } catch (err) {
      this.logger.error({ err }, 'Failed to refresh notification lists');
    }
  }

  async removeBaseSubscribersWithoutAccess(pageIds: string[]): Promise<void> {
    try {
      await this.baseRealtime.removeSubscribersWithoutAccess(pageIds);
    } catch (err) {
      this.logger.error({ err }, 'Failed to remove base subscribers');
    }
  }

  async removeSpaceBaseSubscribersWithoutAccess(spaceId: string): Promise<void> {
    try {
      await this.baseRealtime.removeSpaceSubscribersWithoutAccess(spaceId);
    } catch (err) {
      this.logger.error({ err }, 'Failed to remove space base subscribers');
    }
  }

  emitToSpace(spaceId: string, data: any): void {
    this.server.to(getSpaceRoomName(spaceId)).emit('message', data);
  }

  async emitToSpaceExceptUsers(
    spaceId: string,
    excludeUserIds: string[],
    data: any,
  ): Promise<void> {
    this.server
      .to(getSpaceRoomName(spaceId))
      .except(excludeUserIds.map((id) => getUserRoomName(id)))
      .emit('message', data);
  }

  isTreeEvent(data: any): boolean {
    return TREE_EVENTS.has(data?.operation) && !!data?.spaceId;
  }

  private async broadcastToAuthorizedUsers(
    room: string,
    excludeSocketId: string | null,
    pageId: string,
    data: any,
  ): Promise<void> {
    const sockets = await this.server.in(room).fetchSockets();

    // Exclude only the originating socket, not every socket of the originating
    // user. Excluding by userId silently dropped the originator's other tabs
    // from receiving restricted-space tree events.
    const otherSockets = excludeSocketId
      ? sockets.filter((s) => s.id !== excludeSocketId)
      : sockets;
    if (otherSockets.length === 0) return;

    const userSocketMap = new Map<string, typeof otherSockets>();
    for (const socket of otherSockets) {
      const userId = socket.data.userId as string;
      if (!userId) continue;
      const existing = userSocketMap.get(userId);
      if (existing) {
        existing.push(socket);
      } else {
        userSocketMap.set(userId, [socket]);
      }
    }

    const candidateUserIds = Array.from(userSocketMap.keys());
    if (candidateUserIds.length === 0) return;

    const authorizedUserIds =
      await this.pagePermissionRepo.getUserIdsWithPageAccess(
        pageId,
        candidateUserIds,
      );

    const authorizedSet = new Set(authorizedUserIds);
    for (const [userId, userSockets] of userSocketMap) {
      if (authorizedSet.has(userId)) {
        for (const socket of userSockets) {
          socket.emit('message', data);
        }
      }
    }
  }

  private async spaceHasRestrictions(spaceId: string): Promise<boolean> {
    const cacheKey = `${WS_SPACE_RESTRICTION_CACHE_PREFIX}${spaceId}`;

    const cached = await this.cacheManager.get<boolean>(cacheKey);
    if (cached !== undefined && cached !== null) {
      return cached;
    }

    const hasRestrictions =
      await this.pagePermissionRepo.hasRestrictedPagesInSpace(spaceId);

    await this.cacheManager.set(cacheKey, hasRestrictions, WS_CACHE_TTL_MS);

    return hasRestrictions;
  }

  private extractPageId(data: any): string | null {
    switch (data.operation) {
      case 'addTreeNode':
        return data.payload?.data?.id ?? null;
      case 'moveTreeNode':
        return data.payload?.id ?? null;
      case 'deleteTreeNode':
        return data.payload?.node?.id ?? null;
      case 'updateOne':
        return data.id ?? null;
      default:
        return null;
    }
  }
}
