import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventName } from '../../../common/events/event.contants';
import { LicenseCheckService } from '../../../integrations/environment/license-check.service';
import { UserSessionRepo } from '@docmost/db/repos/session/user-session.repo';
import { CreateWorkspaceDto } from '../dto/create-workspace.dto';
import { UpdateWorkspaceDto } from '../dto/update-workspace.dto';
import { DEFAULT_MCP_TOOL_NAMES } from '../mcp-tools.constants';
import { SpaceService } from '../../space/services/space.service';
import { CreateSpaceDto } from '../../space/dto/create-space.dto';
import { SpaceRole, UserRole } from '../../../common/helpers/types/permission';
import { SpaceMemberService } from '../../space/services/space-member.service';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { executeTx, invalidateAfterCommit } from '@docmost/db/utils';
import { InjectKysely } from 'nestjs-kysely';
import { Feature } from '../../../common/features';
import { User } from '@docmost/db/types/entity.types';
import { GroupUserRepo } from '@docmost/db/repos/group/group-user.repo';
import { GroupRepo } from '@docmost/db/repos/group/group.repo';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { UpdateWorkspaceUserRoleDto } from '../dto/update-workspace-user-role.dto';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { EnvironmentService } from '../../../integrations/environment/environment.service';
import { DomainService } from '../../../integrations/environment/domain.service';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { addDays } from 'date-fns';
import {
  DEFAULT_ANALYTICS_RETENTION_DAYS,
  DEFAULT_LOCALE,
  DEFAULT_PAGE_ANALYTICS_ACCESS,
  DISALLOWED_HOSTNAMES,
  MAX_CLOUD_ANALYTICS_RETENTION_DAYS,
  WorkspaceStatus,
  WorkspaceUserListStatus,
} from '../workspace.constants';
import {
  getWorkspaceDefaultLocale,
  isAdminActingOnOwner,
} from '../workspace.util';
import { v4 } from 'uuid';
import { InjectQueue } from '@nestjs/bullmq';
import { QueueJob, QueueName } from '../../../integrations/queue/constants';
import { Queue } from 'bullmq';
import {
  generateRandomSuffixNumbers,
  diffAuditTrackedFields,
} from '../../../common/helpers';
import { isPageEmbeddingsTableExists } from '@docmost/db/helpers/helpers';
import { CursorPaginationResult } from '@docmost/db/pagination/cursor-pagination';
import { ShareRepo } from '@docmost/db/repos/share/share.repo';
import { PublicSpaceRepo } from '@docmost/db/repos/public-space/public-space.repo';
import { WatcherRepo } from '@docmost/db/repos/watcher/watcher.repo';
import { FavoriteRepo } from '@docmost/db/repos/favorite/favorite.repo';
import { AuditEvent, AuditResource } from '../../../common/events/audit-events';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../../integrations/audit/audit.service';
import { IntegrationConnectionRepo } from '../../integration/repos/integration-connection.repo';
import { WsService } from '../../../ws/ws.service';
import { CollabAccessService } from '../../../collaboration/services/collab-access.service';
import { WorkspaceSeatService } from './workspace-seat.service';

@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  constructor(
    private workspaceRepo: WorkspaceRepo,
    private spaceService: SpaceService,
    private spaceMemberService: SpaceMemberService,
    private groupRepo: GroupRepo,
    private groupUserRepo: GroupUserRepo,
    private userRepo: UserRepo,
    private environmentService: EnvironmentService,
    private domainService: DomainService,
    private licenseCheckService: LicenseCheckService,
    private shareRepo: ShareRepo,
    private readonly publicSpaceRepo: PublicSpaceRepo,
    private watcherRepo: WatcherRepo,
    private favoriteRepo: FavoriteRepo,
    @InjectKysely() private readonly db: KyselyDB,
    @InjectQueue(QueueName.ATTACHMENT_QUEUE) private attachmentQueue: Queue,
    @InjectQueue(QueueName.BILLING_QUEUE) private billingQueue: Queue,
    @InjectQueue(QueueName.AI_QUEUE) private aiQueue: Queue,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
    private userSessionRepo: UserSessionRepo,
    private integrationConnectionRepo: IntegrationConnectionRepo,
    private wsService: WsService,
    private readonly collabAccessService: CollabAccessService,
    private readonly workspaceSeatService: WorkspaceSeatService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async findById(workspaceId: string) {
    return this.workspaceRepo.findById(workspaceId);
  }

  async getWorkspacePublicData(workspaceId: string) {
    const workspace = await this.db
      .selectFrom('workspaces')
      .select([
        'id',
        'name',
        'logo',
        'hostname',
        'enforceSso',
        'licenseKey',
        'plan',
        'settings',
      ])
      .select((eb) =>
        jsonArrayFrom(
          eb
            .selectFrom('authProviders')
            .select([
              'authProviders.id',
              'authProviders.name',
              'authProviders.type',
            ])
            .where('authProviders.isEnabled', '=', true)
            .where('workspaceId', '=', workspaceId),
        ).as('authProviders'),
      )
      .where('id', '=', workspaceId)
      .executeTakeFirst();

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    const { licenseKey, plan, settings, ...rest } = workspace;

    return {
      ...rest,
      defaultLocale: getWorkspaceDefaultLocale(workspace) ?? DEFAULT_LOCALE,
    };
  }

  async create(
    user: User,
    createWorkspaceDto: CreateWorkspaceDto,
    trx?: KyselyTransaction,
  ) {
    let trialEndAt = undefined;

    const createdWorkspace = await executeTx(
      this.db,
      async (trx) => {
        let hostname = undefined;
        let status = undefined;
        let plan = undefined;
        let billingEmail = undefined;
        let settings = undefined;

        if (this.environmentService.isCloud()) {
          // generate unique hostname
          hostname = await this.generateHostname(
            createWorkspaceDto.hostname ?? createWorkspaceDto.name,
          );
          trialEndAt = addDays(
            new Date(),
            this.environmentService.getBillingTrialDays(),
          );
          status = WorkspaceStatus.Active;
          plan = 'standard';
          billingEmail = user.email;
          settings = { ai: { generative: true, chat: true, search: true } };
        }

        // create workspace
        const workspace = await this.workspaceRepo.insertWorkspace(
          {
            name: createWorkspaceDto.name,
            description: createWorkspaceDto.description,
            hostname,
            status,
            trialEndAt,
            plan,
            billingEmail,
            settings,
          },
          trx,
        );

        // create default group
        const group = await this.groupRepo.createDefaultGroup(workspace.id, {
          userId: user.id,
          trx: trx,
        });

        // add user to workspace
        await trx
          .updateTable('users')
          .set({
            workspaceId: workspace.id,
            role: UserRole.OWNER,
          })
          .where('users.id', '=', user.id)
          .execute();

        // add user to default group created above
        await this.groupUserRepo.insertGroupUser(
          {
            userId: user.id,
            groupId: group.id,
          },
          trx,
        );

        // create default space
        const spaceInfo: CreateSpaceDto = {
          name: 'General',
          slug: 'general',
        };

        const createdSpace = await this.spaceService.create(
          user.id,
          workspace.id,
          spaceInfo,
          trx,
        );

        // and add user to space as owner
        await this.spaceMemberService.addUserToSpace(
          user.id,
          createdSpace.id,
          SpaceRole.ADMIN,
          workspace.id,
          trx,
        );

        // add default group to space as writer
        await this.spaceMemberService.addGroupToSpace(
          group.id,
          createdSpace.id,
          SpaceRole.WRITER,
          workspace.id,
          trx,
        );

        // update default spaceId
        workspace.defaultSpaceId = createdSpace.id;
        await this.workspaceRepo.updateWorkspace(
          {
            defaultSpaceId: createdSpace.id,
          },
          workspace.id,
          trx,
        );

        return workspace;
      },
      trx,
    );

    if (this.environmentService.isCloud() && trialEndAt) {
      try {
        const delay = trialEndAt.getTime() - Date.now();

        await this.billingQueue.add(
          QueueJob.TRIAL_ENDED,
          { workspaceId: createdWorkspace.id },
          { delay },
        );

        await this.billingQueue.add(
          QueueJob.WELCOME_EMAIL,
          { userId: user.id },
          { delay: 30 * 60 * 1000 }, // 30m
        );

        // Saves the embedding fingerprint once the signup transaction has committed
        await this.aiQueue.add(
          QueueJob.WORKSPACE_CREATE_EMBEDDINGS,
          { workspaceId: createdWorkspace.id },
          { delay: 60 * 1000 },
        );
      } catch (err) {
        this.logger.error(err);
      }
    }

    return createdWorkspace;
  }

  async addUserToWorkspace(
    userId: string,
    workspaceId: string,
    assignedRole?: UserRole,
    trx?: KyselyTransaction,
  ): Promise<void> {
    return await executeTx(
      this.db,
      async (trx) => {
        const workspace = await trx
          .selectFrom('workspaces')
          .select(['id', 'defaultRole'])
          .where('workspaces.id', '=', workspaceId)
          .executeTakeFirst();

        if (!workspace) {
          throw new BadRequestException('Workspace not found');
        }

        await trx
          .updateTable('users')
          .set({
            role: assignedRole ?? workspace.defaultRole,
            workspaceId: workspace.id,
          })
          .where('id', '=', userId)
          .execute();
      },
      trx,
    );
  }

  async update(workspaceId: string, updateWorkspaceDto: UpdateWorkspaceDto) {
    if (updateWorkspaceDto.enforceSso) {
      const sso = await this.db
        .selectFrom('authProviders')
        .select(['id'])
        .where('isEnabled', '=', true)
        .where('workspaceId', '=', workspaceId)
        .execute();

      if (sso && sso?.length === 0) {
        throw new BadRequestException(
          'There must be at least one active SSO provider to enforce SSO.',
        );
      }
    }

    if (updateWorkspaceDto.emailDomains) {
      const regex =
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/;
      const emailDomains = updateWorkspaceDto.emailDomains.map((domain) =>
        domain.trim().toLowerCase().replace(/^@/, ''),
      );
      const invalidDomains = emailDomains.filter(
        (domain) => !regex.test(domain),
      );
      if (invalidDomains.length > 0) {
        throw new BadRequestException(
          `Invalid email domains: ${invalidDomains.join(', ')}`,
        );
      }
      updateWorkspaceDto.emailDomains = [...new Set(emailDomains)];
    }

    if (updateWorkspaceDto.hostname) {
      const hostname = updateWorkspaceDto.hostname;
      if (DISALLOWED_HOSTNAMES.includes(hostname)) {
        throw new BadRequestException('Hostname already exists.');
      }
      if (await this.workspaceRepo.hostnameExists(hostname)) {
        throw new BadRequestException('Hostname already exists.');
      }
    }

    const before: Record<string, any> = {};
    const after: Record<string, any> = {};
    const { mcpToolChanges } = updateWorkspaceDto;
    const updatesMcp =
      updateWorkspaceDto.mcpEnabled !== undefined ||
      mcpToolChanges !== undefined;
    const updatesAnalytics =
      updateWorkspaceDto.disableAnalytics !== undefined ||
      updateWorkspaceDto.pageAnalyticsAccess !== undefined ||
      updateWorkspaceDto.analyticsRetentionDays !== undefined;

    if (
      typeof updateWorkspaceDto.disablePublicSharing !== 'undefined' ||
      typeof updateWorkspaceDto.disableExport === 'boolean' ||
      typeof updateWorkspaceDto.trashRetentionDays !== 'undefined' ||
      updatesMcp ||
      typeof updateWorkspaceDto.restrictApiToAdmins !== 'undefined' ||
      updatesAnalytics ||
      typeof updateWorkspaceDto.allowMemberTemplates !== 'undefined' ||
      typeof updateWorkspaceDto.htmlBlocks !== 'undefined' ||
      typeof updateWorkspaceDto.isScimEnabled !== 'undefined' ||
      typeof updateWorkspaceDto.allowPersonalSpaces !== 'undefined' ||
      typeof updateWorkspaceDto.aiChatReadOnly !== 'undefined' ||
      typeof updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly !== 'undefined' ||
      typeof updateWorkspaceDto.enforceMcpOauth !== 'undefined'
    ) {
      const ws = await this.db
        .selectFrom('workspaces')
        .select(['id', 'licenseKey', 'plan', 'trashRetentionDays'])
        .where('id', '=', workspaceId)
        .executeTakeFirst();

      if (!ws) {
        throw new NotFoundException('Workspace not found');
      }

      if (
        updatesMcp &&
        !this.licenseCheckService.hasFeature(
          ws.licenseKey,
          Feature.MCP,
          ws.plan,
        )
      ) {
        throw new ForbiddenException('This feature requires a valid license');
      }

      if (typeof updateWorkspaceDto.isScimEnabled !== 'undefined') {
        if (!this.licenseCheckService.hasFeature(ws.licenseKey, Feature.SCIM, ws.plan)) {
          throw new ForbiddenException(
            'This feature requires a valid license',
          );
        }
      }

      if (typeof updateWorkspaceDto.allowPersonalSpaces !== 'undefined') {
        if (
          !this.licenseCheckService.hasFeature(
            ws.licenseKey,
            Feature.PERSONAL_SPACES,
            ws.plan,
          )
        ) {
          throw new ForbiddenException('This feature requires a valid license');
        }
      }

      if (
        typeof updateWorkspaceDto.aiChatReadOnly !== 'undefined' ||
        typeof updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly !== 'undefined'
      ) {
        if (
          !this.licenseCheckService.hasFeature(
            ws.licenseKey,
            Feature.AI_CONTROLS,
            ws.plan,
          )
        ) {
          throw new ForbiddenException('This feature requires a valid license');
        }
      }

      if (typeof updateWorkspaceDto.enforceMcpOauth !== 'undefined') {
        if (
          !this.licenseCheckService.hasFeature(
            ws.licenseKey,
            Feature.MCP_CONTROLS,
            ws.plan,
          )
        ) {
          throw new ForbiddenException('This feature requires a valid license');
        }
      }

      if (
        updateWorkspaceDto.disableExport === true &&
        !this.licenseCheckService.hasFeature(
          ws.licenseKey,
          Feature.EXPORT_CONTROLS,
          ws.plan,
        )
      ) {
        throw new ForbiddenException('This feature requires a valid license');
      }

      if (
        typeof updateWorkspaceDto.disablePublicSharing !== 'undefined' ||
        typeof updateWorkspaceDto.restrictApiToAdmins !== 'undefined' ||
        typeof updateWorkspaceDto.allowMemberTemplates !== 'undefined'
      ) {
        if (!this.licenseCheckService.hasFeature(ws.licenseKey, Feature.SECURITY_SETTINGS, ws.plan)) {
          throw new ForbiddenException(
            'This feature requires a valid license',
          );
        }
      }

      if (updatesAnalytics) {
        if (
          updateWorkspaceDto.analyticsRetentionDays !== undefined &&
          updateWorkspaceDto.analyticsRetentionDays >
            MAX_CLOUD_ANALYTICS_RETENTION_DAYS &&
          this.environmentService.isCloud()
        ) {
          throw new BadRequestException(
            `Cloud analytics retention cannot exceed ${MAX_CLOUD_ANALYTICS_RETENTION_DAYS} days`,
          );
        }
        if (
          !this.licenseCheckService.hasFeature(
            ws.licenseKey,
            Feature.ANALYTICS,
            ws.plan,
          )
        ) {
          throw new ForbiddenException('This feature requires a valid license');
        }
      }

      if (typeof updateWorkspaceDto.trashRetentionDays !== 'undefined') {
        if (
          !this.licenseCheckService.hasFeature(
            ws.licenseKey,
            Feature.RETENTION,
            ws.plan,
          )
        ) {
          throw new ForbiddenException('This feature requires a valid license');
        }
      }

      if (
        updateWorkspaceDto.htmlBlocks === true &&
        this.environmentService.isDisableHtmlBlocks()
      ) {
        throw new ForbiddenException('HTML blocks are disabled on this server');
      }

      if (
        updateWorkspaceDto.htmlBlocks === true &&
        !this.licenseCheckService.hasFeature(
          ws.licenseKey,
          Feature.HTML_BLOCKS,
          ws.plan,
        )
      ) {
        throw new ForbiddenException('This feature requires a valid license');
      }

      if (
        typeof updateWorkspaceDto.trashRetentionDays !== 'undefined' &&
        updateWorkspaceDto.trashRetentionDays !== ws.trashRetentionDays
      ) {
        before.trashRetentionDays = ws.trashRetentionDays;
        after.trashRetentionDays = updateWorkspaceDto.trashRetentionDays;
      }
    }

    if (
      updateWorkspaceDto.aiSearch &&
      this.environmentService.getAiVectorDriver() !== 'turbopuffer'
    ) {
      const tableExists = await isPageEmbeddingsTableExists(this.db);
      if (!tableExists) {
        throw new BadRequestException(
          'Failed to activate. Make sure pgvector postgres extension is installed.',
        );
      }
    }

    const workspaceBefore = await executeTx(this.db, async (trx) => {
      // Tool changes must be merged with the latest selection under the same lock.
      const current = await this.workspaceRepo.findById(workspaceId, {
        trx,
        withLock: mcpToolChanges !== undefined,
      });
      const settingsBefore = (current?.settings ?? {}) as Record<string, any>;

      if (typeof updateWorkspaceDto.restrictApiToAdmins !== 'undefined') {
        const prev = settingsBefore?.api?.restrictToAdmins ?? false;
        if (prev !== updateWorkspaceDto.restrictApiToAdmins) {
          before.restrictApiToAdmins = prev;
          after.restrictApiToAdmins = updateWorkspaceDto.restrictApiToAdmins;
        }
        await this.workspaceRepo.updateApiSettings(
          workspaceId,
          'restrictToAdmins',
          updateWorkspaceDto.restrictApiToAdmins,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.disableAnalytics !== 'undefined') {
        const prev = settingsBefore?.analytics?.disabled ?? false;
        if (prev !== updateWorkspaceDto.disableAnalytics) {
          before.disableAnalytics = prev;
          after.disableAnalytics = updateWorkspaceDto.disableAnalytics;
        }
        await this.workspaceRepo.updateAnalyticsSettings(
          workspaceId,
          'disabled',
          updateWorkspaceDto.disableAnalytics,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.pageAnalyticsAccess !== 'undefined') {
        const prev =
          settingsBefore.analytics?.pageAccess ?? DEFAULT_PAGE_ANALYTICS_ACCESS;
        if (prev !== updateWorkspaceDto.pageAnalyticsAccess) {
          before.pageAnalyticsAccess = prev;
          after.pageAnalyticsAccess = updateWorkspaceDto.pageAnalyticsAccess;
        }
        await this.workspaceRepo.updateAnalyticsSettings(
          workspaceId,
          'pageAccess',
          updateWorkspaceDto.pageAnalyticsAccess,
          trx,
        );
      }

      if (updateWorkspaceDto.analyticsRetentionDays !== undefined) {
        const previous =
          settingsBefore.analytics?.retentionDays ??
          DEFAULT_ANALYTICS_RETENTION_DAYS;
        if (previous !== updateWorkspaceDto.analyticsRetentionDays) {
          before.analyticsRetentionDays = previous;
          after.analyticsRetentionDays =
            updateWorkspaceDto.analyticsRetentionDays;
          await this.workspaceRepo.updateAnalyticsSettings(
            workspaceId,
            'retentionDays',
            updateWorkspaceDto.analyticsRetentionDays,
            trx,
          );
        }
      }

      if (typeof updateWorkspaceDto.aiSearch !== 'undefined') {
        const prev = settingsBefore?.ai?.search ?? false;
        if (prev !== updateWorkspaceDto.aiSearch) {
          before.aiSearch = prev;
          after.aiSearch = updateWorkspaceDto.aiSearch;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'search',
          updateWorkspaceDto.aiSearch,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.generativeAi !== 'undefined') {
        const prev = settingsBefore?.ai?.generative ?? false;
        if (prev !== updateWorkspaceDto.generativeAi) {
          before.generativeAi = prev;
          after.generativeAi = updateWorkspaceDto.generativeAi;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'generative',
          updateWorkspaceDto.generativeAi,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.disablePublicSharing !== 'undefined') {
        const prev = settingsBefore?.sharing?.disabled ?? false;
        if (prev !== updateWorkspaceDto.disablePublicSharing) {
          before.disablePublicSharing = prev;
          after.disablePublicSharing = updateWorkspaceDto.disablePublicSharing;
        }
        await this.workspaceRepo.updateSharingSettings(
          workspaceId,
          'disabled',
          updateWorkspaceDto.disablePublicSharing,
          trx,
        );
        if (updateWorkspaceDto.disablePublicSharing) {
          await this.shareRepo.deleteByWorkspaceId(workspaceId, trx);
        }
      }

      if (typeof updateWorkspaceDto.disableExport === 'boolean') {
        const prev = settingsBefore?.export?.disabled ?? false;
        if (prev !== updateWorkspaceDto.disableExport) {
          before.disableExport = prev;
          after.disableExport = updateWorkspaceDto.disableExport;
        }
        await this.workspaceRepo.updateExportSettings(
          workspaceId,
          'disabled',
          updateWorkspaceDto.disableExport,
          trx,
        );
      }

      if (
        !this.environmentService.isBetaPublicSpaces() &&
        (typeof updateWorkspaceDto.allowPublicSpaces !== 'undefined' ||
          typeof updateWorkspaceDto.publicSpacesDirectory !== 'undefined')
      ) {
        throw new ForbiddenException(
          'Public spaces are not enabled on this instance',
        );
      }

      if (typeof updateWorkspaceDto.allowPublicSpaces !== 'undefined') {
        const prev = settingsBefore?.publicSpaces?.enabled ?? false;
        if (prev !== updateWorkspaceDto.allowPublicSpaces) {
          before.allowPublicSpaces = prev;
          after.allowPublicSpaces = updateWorkspaceDto.allowPublicSpaces;
        }
        await this.workspaceRepo.updatePublicSpacesSettings(
          workspaceId,
          'enabled',
          updateWorkspaceDto.allowPublicSpaces,
          trx,
        );
        if (!updateWorkspaceDto.allowPublicSpaces) {
          await this.publicSpaceRepo.disableByWorkspaceId(workspaceId, trx);
        }
      }

      if (typeof updateWorkspaceDto.publicSpacesDirectory !== 'undefined') {
        const prev = settingsBefore?.publicSpaces?.directory ?? false;
        if (prev !== updateWorkspaceDto.publicSpacesDirectory) {
          before.publicSpacesDirectory = prev;
          after.publicSpacesDirectory = updateWorkspaceDto.publicSpacesDirectory;
        }
        await this.workspaceRepo.updatePublicSpacesSettings(
          workspaceId,
          'directory',
          updateWorkspaceDto.publicSpacesDirectory,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.mcpEnabled !== 'undefined') {
        const prev = settingsBefore?.ai?.mcp ?? false;
        if (prev !== updateWorkspaceDto.mcpEnabled) {
          before.mcpEnabled = prev;
          after.mcpEnabled = updateWorkspaceDto.mcpEnabled;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'mcp',
          updateWorkspaceDto.mcpEnabled,
          trx,
        );
      }

      if (mcpToolChanges !== undefined) {
        const prev: string[] =
          settingsBefore.ai?.mcpTools ?? DEFAULT_MCP_TOOL_NAMES;
        const enabled = new Set(prev);
        const changes = Object.entries(mcpToolChanges).filter(
          ([name, value]) => enabled.has(name) !== value,
        );
        if (changes.length > 0) {
          for (const [name, value] of changes) {
            if (value) enabled.add(name);
            else enabled.delete(name);
          }
          const next = [...enabled];
          before.mcpTools = prev;
          after.mcpTools = next;
          await this.workspaceRepo.updateAiSettings(
            workspaceId,
            'mcpTools',
            next,
            trx,
          );
        }
      }

      if (typeof updateWorkspaceDto.allowMemberTemplates !== 'undefined') {
        const prev = settingsBefore?.templates?.allowMemberTemplates ?? false;
        if (prev !== updateWorkspaceDto.allowMemberTemplates) {
          before.allowMemberTemplates = prev;
          after.allowMemberTemplates = updateWorkspaceDto.allowMemberTemplates;
        }
        await this.workspaceRepo.updateTemplateSettings(
          workspaceId,
          'allowMemberTemplates',
          updateWorkspaceDto.allowMemberTemplates,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.htmlBlocks !== 'undefined') {
        const prev = settingsBefore?.htmlBlocks?.enabled ?? false;
        if (prev !== updateWorkspaceDto.htmlBlocks) {
          before.htmlBlocks = prev;
          after.htmlBlocks = updateWorkspaceDto.htmlBlocks;
        }
        await this.workspaceRepo.updateHtmlBlockSettings(
          workspaceId,
          'enabled',
          updateWorkspaceDto.htmlBlocks,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.aiChat !== 'undefined') {
        const prev = settingsBefore?.ai?.chat ?? false;
        if (prev !== updateWorkspaceDto.aiChat) {
          before.aiChat = prev;
          after.aiChat = updateWorkspaceDto.aiChat;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'chat',
          updateWorkspaceDto.aiChat,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.aiChatReadOnly !== 'undefined') {
        const prev = settingsBefore?.ai?.chatReadOnly ?? false;
        if (prev !== updateWorkspaceDto.aiChatReadOnly) {
          before.aiChatReadOnly = prev;
          after.aiChatReadOnly = updateWorkspaceDto.aiChatReadOnly;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'chatReadOnly',
          updateWorkspaceDto.aiChatReadOnly,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly !== 'undefined') {
        const prev = settingsBefore?.ai?.chatWorkspaceKnowledgeOnly ?? false;
        if (prev !== updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly) {
          before.aiChatWorkspaceKnowledgeOnly = prev;
          after.aiChatWorkspaceKnowledgeOnly = updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'chatWorkspaceKnowledgeOnly',
          updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.enforceMcpOauth !== 'undefined') {
        const prev = settingsBefore?.ai?.enforceMcpOauth ?? false;
        if (prev !== updateWorkspaceDto.enforceMcpOauth) {
          before.enforceMcpOauth = prev;
          after.enforceMcpOauth = updateWorkspaceDto.enforceMcpOauth;
        }
        await this.workspaceRepo.updateAiSettings(
          workspaceId,
          'enforceMcpOauth',
          updateWorkspaceDto.enforceMcpOauth,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.allowPersonalSpaces !== 'undefined') {
        const prev = settingsBefore?.spaces?.allowPersonal ?? false;
        if (prev !== updateWorkspaceDto.allowPersonalSpaces) {
          before.allowPersonalSpaces = prev;
          after.allowPersonalSpaces = updateWorkspaceDto.allowPersonalSpaces;
        }
        await this.workspaceRepo.updateSpaceSettings(
          workspaceId,
          'allowPersonal',
          updateWorkspaceDto.allowPersonalSpaces,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.defaultPageEditMode !== 'undefined') {
        const prev = settingsBefore?.defaultPageEditMode ?? null;
        const next = updateWorkspaceDto.defaultPageEditMode.toLowerCase();
        if (prev !== next) {
          before.defaultPageEditMode = prev;
          after.defaultPageEditMode = next;
        }
        await this.workspaceRepo.updateDefaultPageEditMode(
          workspaceId,
          next,
          trx,
        );
      }

      if (typeof updateWorkspaceDto.defaultLocale !== 'undefined') {
        const prev = getWorkspaceDefaultLocale(current) ?? DEFAULT_LOCALE;
        if (prev !== updateWorkspaceDto.defaultLocale) {
          before.defaultLocale = prev;
          after.defaultLocale = updateWorkspaceDto.defaultLocale;
        }
        await this.workspaceRepo.updateDefaultLocale(
          workspaceId,
          updateWorkspaceDto.defaultLocale,
          trx,
        );
      }

      delete updateWorkspaceDto.restrictApiToAdmins;
      delete updateWorkspaceDto.disableAnalytics;
      delete updateWorkspaceDto.pageAnalyticsAccess;
      delete updateWorkspaceDto.analyticsRetentionDays;
      delete updateWorkspaceDto.aiSearch;
      delete updateWorkspaceDto.generativeAi;
      delete updateWorkspaceDto.disablePublicSharing;
      delete updateWorkspaceDto.disableExport;
      delete updateWorkspaceDto.allowPublicSpaces;
      delete updateWorkspaceDto.publicSpacesDirectory;
      delete updateWorkspaceDto.mcpEnabled;
      delete updateWorkspaceDto.mcpToolChanges;
      delete updateWorkspaceDto.allowMemberTemplates;
      delete updateWorkspaceDto.htmlBlocks;
      delete updateWorkspaceDto.aiChat;
      delete updateWorkspaceDto.allowPersonalSpaces;
      delete updateWorkspaceDto.defaultPageEditMode;
      delete updateWorkspaceDto.defaultLocale;
      delete updateWorkspaceDto.aiChatReadOnly;
      delete updateWorkspaceDto.aiChatWorkspaceKnowledgeOnly;
      delete updateWorkspaceDto.enforceMcpOauth;

      if (Object.keys(updateWorkspaceDto).length > 0) {
        await this.workspaceRepo.updateWorkspace(
          updateWorkspaceDto,
          workspaceId,
          trx,
        );
      }
      return current;
    });

    if (
      after.disableAnalytics !== undefined ||
      after.pageAnalyticsAccess !== undefined ||
      after.analyticsRetentionDays !== undefined
    ) {
      this.eventEmitter.emit(EventName.WORKSPACE_UPDATED, { workspaceId });
    }

    if (after.aiSearch === true) {
      await this.aiQueue.add(QueueJob.WORKSPACE_CREATE_EMBEDDINGS, {
        workspaceId,
      });
    } else if (after.aiSearch === false) {
      const deleteJobId = `ai-search-disabled-${workspaceId}`;
      await this.aiQueue.add(
        QueueJob.WORKSPACE_DELETE_EMBEDDINGS,
        { workspaceId },
        {
          jobId: deleteJobId,
          delay: 24 * 60 * 60 * 1000,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    }

    const workspace = await this.workspaceRepo.findById(workspaceId, {
      withMemberCount: true,
      withLicenseKey: true,
    });

    const columnChanges = diffAuditTrackedFields(
      [
        'name',
        'logo',
        'enforceSso',
        'enforceMfa',
        'emailDomains',
        'isScimEnabled',
      ],
      updateWorkspaceDto,
      workspaceBefore,
      workspace,
    );
    if (columnChanges) {
      Object.assign(before, columnChanges.before);
      Object.assign(after, columnChanges.after);
    }

    if (Object.keys(after).length > 0) {
      this.auditService.log({
        event: AuditEvent.WORKSPACE_UPDATED,
        resourceType: AuditResource.WORKSPACE,
        resourceId: workspaceId,
        changes: { before, after },
      });
    }

    const { licenseKey, ...rest } = workspace;
    return rest;
  }

  async getWorkspaceUsers(
    workspaceId: string,
    pagination: PaginationOptions,
    opts?: { status?: WorkspaceUserListStatus; adminView?: boolean },
  ): Promise<CursorPaginationResult<User>> {
    return this.userRepo.getUsersPaginated(workspaceId, pagination, opts);
  }

  async updateWorkspaceUserRole(
    authUser: User,
    userRoleDto: UpdateWorkspaceUserRoleDto,
    workspaceId: string,
  ) {
    const newRole = userRoleDto.role.toLowerCase();
    const result = await executeTx(this.db, async (trx) => {
      const workspace = await this.workspaceRepo.findById(workspaceId, {
        withLock: true,
        trx,
      });
      if (!workspace) {
        throw new NotFoundException('Workspace not found');
      }

      const user = await this.userRepo.findById(
        userRoleDto.userId,
        workspaceId,
        { trx },
      );
      if (!user) {
        throw new BadRequestException('Workspace member not found');
      }

      if (
        isAdminActingOnOwner(authUser.role, newRole) ||
        isAdminActingOnOwner(authUser.role, user.role)
      ) {
        throw new ForbiddenException();
      }

      if (user.role === newRole) {
        return { changed: false, user };
      }

      if (
        user.role === UserRole.OWNER &&
        !user.deletedAt &&
        !user.deactivatedAt
      ) {
        await this.validateLastWorkspaceOwner(workspaceId, trx);
      }

      await this.userRepo.updateUser(
        {
          role: newRole,
        },
        user.id,
        workspaceId,
        trx,
      );

      return { changed: true, user };
    });

    if (!result.changed) {
      return result.user;
    }

    const { user } = result;

    this.auditService.log({
      event: AuditEvent.USER_ROLE_CHANGED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      changes: {
        before: { role: user.role },
        after: { role: newRole },
      },
    });
  }

  async generateHostname(
    name: string,
    trx?: KyselyTransaction,
  ): Promise<string> {
    let subdomain = name
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .substring(0, 20)
      .replace(/^-+|-+$/g, ''); //remove any hyphen at the start or end
    // Ensure we leave room for a random suffix.
    const maxSuffixLength = 6;

    if (subdomain.length < 4) {
      subdomain = `${subdomain}-${generateRandomSuffixNumbers(maxSuffixLength)}`;
    }

    if (DISALLOWED_HOSTNAMES.includes(subdomain)) {
      subdomain = `workspace-${generateRandomSuffixNumbers(maxSuffixLength)}`;
    }

    let uniqueHostname = subdomain;

    while (true) {
      const exists = await this.workspaceRepo.hostnameExists(
        uniqueHostname,
        trx,
      );
      if (!exists) {
        break;
      }
      // Append a random suffix and retry.
      const randomSuffix = generateRandomSuffixNumbers(maxSuffixLength);
      uniqueHostname = `${subdomain}-${randomSuffix}`.substring(0, 25);
    }

    return uniqueHostname;
  }

  async checkHostname(hostname: string) {
    const exists = await this.workspaceRepo.hostnameExists(hostname);
    if (!exists) {
      throw new NotFoundException('Hostname not found');
    }
    return { hostname: this.domainService.getUrl(hostname) };
  }

  async deactivateUser(
    authUser: User,
    userId: string,
    workspaceId: string,
  ): Promise<void> {
    const user = await executeTx(this.db, async (trx) => {
      const workspace = await this.workspaceRepo.findById(workspaceId, {
        withLock: true,
        trx,
      });
      if (!workspace) {
        throw new NotFoundException('Workspace not found');
      }

      const user = await this.userRepo.findById(userId, workspaceId, { trx });
      if (!user || user.deletedAt) {
        throw new BadRequestException('Workspace member not found');
      }

      if (user.deactivatedAt) {
        throw new BadRequestException('User is already deactivated');
      }

      if (authUser.id === userId) {
        throw new BadRequestException('You cannot deactivate yourself');
      }

      if (isAdminActingOnOwner(authUser.role, user.role)) {
        throw new BadRequestException(
          'You cannot deactivate a user with owner role',
        );
      }

      if (user.role === UserRole.OWNER) {
        await this.validateLastWorkspaceOwner(workspaceId, trx);
      }

      await this.userRepo.updateUser(
        { deactivatedAt: new Date() },
        userId,
        workspaceId,
        trx,
      );
      await this.userSessionRepo.revokeByUserId(userId, workspaceId, trx);
      await this.integrationConnectionRepo.deleteUserConnections(userId, trx);

      return user;
    });

    this.wsService.disconnectUser(userId);
    await this.collabAccessService.recheckAccess({ userIds: [userId] });

    this.auditService.log({
      event: AuditEvent.USER_DEACTIVATED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      changes: {
        before: {
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });

    await this.workspaceSeatService.refreshSeatUsage(workspaceId);
  }

  async activateUser(
    authUser: User,
    userId: string,
    workspaceId: string,
  ): Promise<void> {
    const user = await this.userRepo.findById(userId, workspaceId);

    if (!user || user.deletedAt) {
      throw new BadRequestException('Workspace member not found');
    }

    if (!user.deactivatedAt) {
      throw new BadRequestException('User is not deactivated');
    }

    if (isAdminActingOnOwner(authUser.role, user.role)) {
      throw new BadRequestException(
        'You cannot activate a user with owner role',
      );
    }

    await this.workspaceSeatService.assertSeatsAvailable(workspaceId);

    await this.userRepo.updateUser(
      { deactivatedAt: null },
      userId,
      workspaceId,
    );

    this.auditService.log({
      event: AuditEvent.USER_ACTIVATED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      changes: {
        before: {
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });
  }

  async deleteUser(
    authUser: User,
    userId: string,
    workspaceId: string,
  ): Promise<void> {
    const user = await executeTx(this.db, async (trx) => {
      const workspace = await this.workspaceRepo.findById(workspaceId, {
        withLock: true,
        trx,
      });
      if (!workspace) {
        throw new NotFoundException('Workspace not found');
      }

      const user = await this.userRepo.findById(userId, workspaceId, { trx });
      if (!user || user.deletedAt) {
        throw new BadRequestException('Workspace member not found');
      }

      if (authUser.id === userId) {
        throw new BadRequestException('You cannot delete yourself');
      }

      if (isAdminActingOnOwner(authUser.role, user.role)) {
        throw new BadRequestException(
          'You cannot delete a user with owner role',
        );
      }

      if (user.role === UserRole.OWNER && !user.deactivatedAt) {
        await this.validateLastWorkspaceOwner(workspaceId, trx);
      }

      await this.userRepo.updateUser(
        {
          name: 'Deleted user',
          email: v4() + '@deleted.docmost.com',
          avatarUrl: null,
          timezone: null,
          settings: null,
          deletedAt: new Date(),
        },
        userId,
        workspaceId,
        trx,
      );

      const groups = await trx
        .deleteFrom('groupUsers')
        .where('userId', '=', userId)
        .returning('groupId')
        .execute();
      const spaces = await trx
        .deleteFrom('spaceMembers')
        .where('userId', '=', userId)
        .returning('spaceId')
        .execute();
      await invalidateAfterCommit(trx, () =>
        this.spaceMemberService.invalidateMemberCounts(
          spaces.map((row) => row.spaceId),
          groups.map((row) => row.groupId),
        ),
      );
      await trx
        .deleteFrom('authAccounts')
        .where('userId', '=', userId)
        .execute();

      await this.watcherRepo.deleteByUserAndWorkspace(userId, workspaceId, {
        trx,
      });

      await this.favoriteRepo.deleteByUserAndWorkspace(userId, workspaceId, {
        trx,
      });

      await this.userSessionRepo.revokeByUserId(userId, workspaceId, trx);
      await this.integrationConnectionRepo.deleteUserConnections(userId, trx);

      return user;
    });

    this.wsService.disconnectUser(userId);
    await this.collabAccessService.recheckAccess({ userIds: [userId] });

    this.auditService.log({
      event: AuditEvent.USER_DELETED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      changes: {
        before: {
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });

    try {
      await this.attachmentQueue.add(QueueJob.DELETE_USER_AVATARS, user);
    } catch (err) {
      // empty
    }

    await this.workspaceSeatService.refreshSeatUsage(workspaceId);
  }

  private async validateLastWorkspaceOwner(
    workspaceId: string,
    trx: KyselyTransaction,
  ): Promise<void> {
    const workspaceOwnerCount = await this.userRepo.roleCountByWorkspaceId(
      UserRole.OWNER,
      workspaceId,
      trx,
    );
    if (workspaceOwnerCount <= 1) {
      throw new BadRequestException(
        'There must be at least one workspace owner',
      );
    }
  }
}
