import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { GroupUserRepo } from '@docmost/db/repos/group/group-user.repo';
import { AddSpaceMembersDto } from '../dto/add-space-members.dto';
import { InjectKysely } from 'nestjs-kysely';
import { Space, User } from '@docmost/db/types/entity.types';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { RemoveSpaceMemberDto } from '../dto/remove-space-member.dto';
import { UpdateSpaceMemberRoleDto } from '../dto/update-space-member-role.dto';
import { SpaceRole } from '../../../common/helpers/types/permission';
import { SpaceListStatus } from '../space.constants';
import { CursorPaginationResult } from '@docmost/db/pagination/cursor-pagination';
import { WatcherRepo } from '@docmost/db/repos/watcher/watcher.repo';
import { FavoriteRepo } from '@docmost/db/repos/favorite/favorite.repo';
import { executeTx } from '@docmost/db/utils';
import { AuditEvent, AuditResource } from '../../../common/events/audit-events';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../../integrations/audit/audit.service';
import { WsService } from '../../../ws/ws.service';
import { CollabAccessService } from '../../../collaboration/services/collab-access.service';

@Injectable()
export class SpaceMemberService {
  constructor(
    private spaceMemberRepo: SpaceMemberRepo,
    private groupUserRepo: GroupUserRepo,
    private spaceRepo: SpaceRepo,
    private watcherRepo: WatcherRepo,
    private favoriteRepo: FavoriteRepo,
    @InjectKysely() private readonly db: KyselyDB,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
    private readonly wsService: WsService,
    private readonly collabAccessService: CollabAccessService,
  ) {}

  async addUserToSpace(
    userId: string,
    spaceId: string,
    role: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    //if (existingSpaceUser) {
    //           throw new BadRequestException('User already added to this space');
    //         }
    await this.spaceMemberRepo.insertSpaceMember(
      {
        userId: userId,
        spaceId: spaceId,
        role: role,
      },
      trx,
    );
  }

  async addGroupToSpace(
    groupId: string,
    spaceId: string,
    role: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    await this.spaceMemberRepo.insertSpaceMember(
      {
        groupId: groupId,
        spaceId: spaceId,
        role: role,
      },
      trx,
    );
  }

  /*
   * get members of a space.
   * can be a group or user
   */
  async getSpaceMembers(
    spaceId: string,
    workspaceId: string,
    pagination: PaginationOptions,
    opts?: { adminView?: boolean },
  ): Promise<CursorPaginationResult<any>> {
    const space = await this.spaceRepo.findById(spaceId, workspaceId);
    if (!space) {
      throw new NotFoundException('Space not found');
    }

    return await this.spaceMemberRepo.getSpaceMembersPaginated(
      spaceId,
      pagination,
      opts,
    );
  }

  async addMembersToSpaceBatch(
    dto: AddSpaceMembersDto,
    authUser: User,
    workspaceId: string,
  ): Promise<void> {

    const space = await this.spaceRepo.findById(dto.spaceId, workspaceId);
    if (!space) {
      throw new NotFoundException('Space not found');
    }

    // make sure we have valid workspace users
    const validUsersQuery = this.db
      .selectFrom('users')
      .select(['id', 'name'])
      .where('users.id', 'in', dto.userIds)
      .where('users.workspaceId', '=', workspaceId)
      // using this because we can not use easily use onConflict with two unique indexes.
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('spaceMembers')
              .select('id')
              .whereRef('spaceMembers.userId', '=', 'users.id')
              .where('spaceMembers.spaceId', '=', dto.spaceId),
          ),
        ),
      );

    const validGroupsQuery = this.db
      .selectFrom('groups')
      .select(['id', 'name'])
      .where('groups.id', 'in', dto.groupIds)
      .where('groups.workspaceId', '=', workspaceId)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('spaceMembers')
              .select('id')
              .whereRef('spaceMembers.groupId', '=', 'groups.id')
              .where('spaceMembers.spaceId', '=', dto.spaceId),
          ),
        ),
      );

    let validUsers = [],
      validGroups = [];
    if (dto.userIds && dto.userIds.length > 0) {
      validUsers = await validUsersQuery.execute();
    }
    if (dto.groupIds && dto.groupIds.length > 0) {
      validGroups = await validGroupsQuery.execute();
    }

    const usersToAdd = [];
    for (const user of validUsers) {
      usersToAdd.push({
        spaceId: dto.spaceId,
        userId: user.id,
        role: dto.role,
        addedById: authUser.id,
      });
    }

    const groupsToAdd = [];
    for (const group of validGroups) {
      groupsToAdd.push({
        spaceId: dto.spaceId,
        groupId: group.id,
        role: dto.role,
        addedById: authUser.id,
      });
    }

    const membersToAdd = [...usersToAdd, ...groupsToAdd];

    if (membersToAdd.length > 0) {
      await this.spaceMemberRepo.insertSpaceMember(membersToAdd);
      await this.spaceMemberRepo.invalidateMemberCounts([space.id]);

      // Audit log for each member added
      for (const user of validUsers) {
        this.auditService.log({
          event: AuditEvent.SPACE_MEMBER_ADDED,
          resourceType: AuditResource.SPACE_MEMBER,
          resourceId: dto.spaceId,
          spaceId: dto.spaceId,
          changes: {
            after: { role: dto.role },
          },
          metadata: {
            spaceId: dto.spaceId,
            spaceName: space.name,
            userId: user.id,
            userName: user.name,
            memberType: 'user',
          },
        });
      }

      for (const group of validGroups) {
        this.auditService.log({
          event: AuditEvent.SPACE_MEMBER_ADDED,
          resourceType: AuditResource.SPACE_MEMBER,
          resourceId: dto.spaceId,
          spaceId: dto.spaceId,
          changes: {
            after: { role: dto.role },
          },
          metadata: {
            spaceId: dto.spaceId,
            spaceName: space.name,
            groupId: group.id,
            groupName: group.name,
            memberType: 'group',
          },
        });
      }
    }
  }

  async removeMemberFromSpace(
    dto: RemoveSpaceMemberDto,
    workspaceId: string,
  ): Promise<void> {
    const memberTypeId = dto.userId
      ? { userId: dto.userId }
      : dto.groupId
        ? { groupId: dto.groupId }
        : null;

    if (!memberTypeId) {
      throw new BadRequestException(
        'Please provide a valid userId or groupId to remove',
      );
    }

    let affectedUserIds: string[] = [];
    if (dto.userId) {
      affectedUserIds = [dto.userId];
    } else if (dto.groupId) {
      affectedUserIds = await this.groupUserRepo.getUserIdsByGroupId(
        dto.groupId,
      );
    }

    const { space, spaceMember } = await executeTx(this.db, async (trx) => {
      const space = await this.spaceRepo.findById(
        dto.spaceId,
        workspaceId,
        { withLock: true, trx },
      );
      if (!space) {
        throw new NotFoundException('Space not found');
      }

      const spaceMember = await this.spaceMemberRepo.getSpaceMemberByTypeId(
        dto.spaceId,
        memberTypeId,
        trx,
      );
      if (!spaceMember) {
        throw new NotFoundException('Space membership not found');
      }

      if (spaceMember.role === SpaceRole.ADMIN) {
        await this.validateLastAdmin(dto.spaceId, trx);
      }

      await this.spaceMemberRepo.removeSpaceMemberById(
        spaceMember.id,
        dto.spaceId,
        { trx },
      );

      await this.watcherRepo.deleteByUsersWithoutSpaceAccess(
        affectedUserIds,
        dto.spaceId,
        { trx },
      );

      await this.favoriteRepo.deleteByUsersWithoutSpaceAccess(
        affectedUserIds,
        dto.spaceId,
        { trx },
      );

      return { space, spaceMember };
    });

    await this.collabAccessService.recheckAccess({ userIds: affectedUserIds });
    await this.wsService.removeUsersWithoutSpaceAccess(affectedUserIds, [
      dto.spaceId,
    ]);

    await this.spaceMemberRepo.invalidateMemberCounts([space.id]);
    this.auditService.log({
      event: AuditEvent.SPACE_MEMBER_REMOVED,
      resourceType: AuditResource.SPACE_MEMBER,
      resourceId: dto.spaceId,
      spaceId: dto.spaceId,
      changes: {
        before: { role: spaceMember.role },
      },
      metadata: {
        spaceId: dto.spaceId,
        spaceName: space.name,
        userId: spaceMember.userId,
        groupId: spaceMember.groupId,
        memberType: spaceMember.userId ? 'user' : 'group',
      },
    });
  }

  async updateSpaceMemberRole(
    dto: UpdateSpaceMemberRoleDto,
    workspaceId: string,
  ): Promise<void> {
    const memberTypeId = dto.userId
      ? { userId: dto.userId }
      : dto.groupId
        ? { groupId: dto.groupId }
        : null;

    if (!memberTypeId) {
      throw new BadRequestException(
        'Please provide a valid userId or groupId to remove',
      );
    }

    const result = await executeTx(this.db, async (trx) => {
      const space = await this.spaceRepo.findById(
        dto.spaceId,
        workspaceId,
        { withLock: true, trx },
      );
      if (!space) {
        throw new NotFoundException('Space not found');
      }

      const spaceMember = await this.spaceMemberRepo.getSpaceMemberByTypeId(
        dto.spaceId,
        memberTypeId,
        trx,
      );
      if (!spaceMember) {
        throw new NotFoundException('Space membership not found');
      }

      if (spaceMember.role === dto.role) {
        return { changed: false, space, spaceMember, demotedUserIds: [] };
      }

      if (spaceMember.role === SpaceRole.ADMIN) {
        await this.validateLastAdmin(dto.spaceId, trx);
      }

      await this.spaceMemberRepo.updateSpaceMember(
        { role: dto.role },
        spaceMember.id,
        dto.spaceId,
        trx,
      );

      let demotedUserIds: string[] = [];
      if (dto.role === SpaceRole.READER) {
        demotedUserIds = spaceMember.userId
          ? [spaceMember.userId]
          : await this.groupUserRepo.getUserIdsByGroupId(spaceMember.groupId, {
              trx,
            });
      }

      return { changed: true, space, spaceMember, demotedUserIds };
    });

    if (!result.changed) {
      return;
    }

    const { space, spaceMember, demotedUserIds } = result;

    await this.collabAccessService.recheckAccess({ userIds: demotedUserIds });

    this.auditService.log({
      event: AuditEvent.SPACE_MEMBER_ROLE_CHANGED,
      resourceType: AuditResource.SPACE_MEMBER,
      resourceId: dto.spaceId,
      spaceId: dto.spaceId,
      changes: {
        before: { role: spaceMember.role },
        after: { role: dto.role },
      },
      metadata: {
        spaceId: dto.spaceId,
        spaceName: space.name,
        userId: spaceMember.userId,
        groupId: spaceMember.groupId,
        memberType: spaceMember.userId ? 'user' : 'group',
      },
    });
  }

  async validateLastAdmin(
    spaceId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const spaceOwnerCount = await this.spaceMemberRepo.roleCountBySpaceId(
      SpaceRole.ADMIN,
      spaceId,
      trx,
    );
    if (spaceOwnerCount <= 1) {
      throw new BadRequestException(
        'There must be at least one space admin with full access',
      );
    }
  }

  async invalidateMemberCounts(spaceIds: string[], groupIds: string[]) {
    const groupSpaces =
      await this.spaceMemberRepo.getSpaceIdsByGroupIds(groupIds);
    const ids = new Set([...spaceIds, ...groupSpaces]);
    await this.spaceMemberRepo.invalidateMemberCounts([...ids]);
  }

  async getMemberCount(spaceId: string): Promise<number> {
    const counts = await this.spaceMemberRepo.getMemberCounts([spaceId]);
    return counts.get(spaceId) ?? 0;
  }

  async getUserSpaces(
    userId: string,
    pagination: PaginationOptions,
    opts?: { status?: SpaceListStatus; includeMemberCount?: boolean },
  ): Promise<CursorPaginationResult<Space>> {
    return this.spaceMemberRepo.getUserSpaces(userId, pagination, opts);
  }
}
