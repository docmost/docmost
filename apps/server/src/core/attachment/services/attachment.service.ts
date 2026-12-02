import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Readable } from 'stream';
import { finished } from 'node:stream/promises';
import { StorageService } from '../../../integrations/storage/storage.service';
import { StorageOption } from '../../../integrations/storage/interfaces';
import { MultipartFile } from '@fastify/multipart';
import {
  getAttachmentFolderPath,
  PreparedFile,
  prepareFile,
  validateFileType,
} from '../attachment.utils';
import { v4 as uuid4, v5 as uuid5, v7 as uuid7 } from 'uuid';
import { AttachmentRepo } from '@docmost/db/repos/attachment/attachment.repo';
import {
  AttachmentType,
  type DiagramType,
  validImageExtensions,
} from '../attachment.constants';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import {
  Attachment,
  Space,
  User,
  Workspace,
} from '@docmost/db/types/entity.types';
import { InjectKysely } from 'nestjs-kysely';
import { executeTx } from '@docmost/db/utils';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { InjectQueue } from '@nestjs/bullmq';
import { QueueJob, QueueName } from '../../../integrations/queue/constants';
import { Queue } from 'bullmq';
import { streamMultipartFile } from '../../../common/helpers';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import {
  getCoverAttachmentId,
  queueCoverCleanup,
} from '../../page/page-cover.utils';
import {
  COVER_IMAGE_MIME_TYPES,
  COVER_MAX_BYTES,
} from '../../page/page-cover.constants';

@Injectable()
export class AttachmentService {
  private readonly logger = new Logger(AttachmentService.name);
  constructor(
    private readonly storageService: StorageService,
    private readonly attachmentRepo: AttachmentRepo,
    private readonly userRepo: UserRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly spaceRepo: SpaceRepo,
    @InjectKysely() private readonly db: KyselyDB,
    @InjectQueue(QueueName.ATTACHMENT_QUEUE) private attachmentQueue: Queue,
    private readonly pageRepo: PageRepo,
  ) {}

  async uploadFile(opts: {
    filePromise: Promise<MultipartFile>;
    pageId?: string;
    templateId?: string;
    userId: string;
    spaceId: string;
    workspaceId: string;
    previousAttachmentId?: string;
    publishId?: string;
    type?: AttachmentType.File | AttachmentType.PageCover;
    diagramType?: DiagramType;
  }) {
    const { filePromise, pageId, templateId, spaceId, userId, workspaceId } =
      opts;
    const type = opts.type ?? AttachmentType.File;
    const diagramType = opts.diagramType;
    const preparedFile: PreparedFile = await prepareFile(filePromise, {
      skipBuffer: true,
      preserveSpaces: !!diagramType,
    });

    if (
      diagramType &&
      (preparedFile.fileExtension !== '.svg' ||
        !preparedFile.fileName.toLowerCase().endsWith('.svg'))
    ) {
      throw new BadRequestException('Diagrams must be SVG files');
    }

    if (
      type === AttachmentType.PageCover &&
      !COVER_IMAGE_MIME_TYPES.includes(preparedFile.mimeType)
    ) {
      throw new BadRequestException('Cover must be a JPG, PNG or WebP image');
    }

    // Scope each publish ID to its author, target and starting revision.
    const diagramPublishId =
      diagramType && opts.publishId
        ? uuid5(
            [
              workspaceId,
              userId,
              pageId,
              templateId,
              diagramType,
              opts.previousAttachmentId,
            ].join('/'),
            opts.publishId,
          )
        : undefined;
    const findPublished = () =>
      diagramPublishId &&
      this.attachmentRepo.findDiagramPublish(diagramPublishId, opts);
    const published = await findPublished();
    if (published) {
      await streamMultipartFile(preparedFile.multiPartFile, (stream) =>
        finished(stream.resume()),
      );
      return { attachment: published, created: false };
    }

    let previous: Attachment | undefined;
    if (opts.previousAttachmentId) {
      const source = await this.attachmentRepo.findById(
        opts.previousAttachmentId,
      );
      if (
        !source ||
        !diagramType ||
        source.type !== AttachmentType.File ||
        source.fileExt.toLowerCase() !== '.svg' ||
        source.aiChatId ||
        source.deletedAt ||
        source.workspaceId !== workspaceId ||
        (source.pageId ?? null) !== (pageId ?? null) ||
        (source.templateId ?? null) !== (templateId ?? null) ||
        (source.diagramType !== null && source.diagramType !== diagramType)
      ) {
        throw new BadRequestException('Invalid previous diagram revision');
      }
      // An untyped SVG may also be embedded as an ordinary image.
      if (source.diagramType) previous = source;
    }

    const attachmentId = uuid7();
    const filePath = `${getAttachmentFolderPath(AttachmentType.File, workspaceId)}/${attachmentId}/${preparedFile.fileName}`;

    if (previous) preparedFile.fileName = previous.fileName;

    // Update fileSize from the consumed stream
    const isCover = type === AttachmentType.PageCover;
    try {
      preparedFile.fileSize = await streamMultipartFile(
        preparedFile.multiPartFile,
        (stream) => this.uploadToDrive(filePath, stream),
        isCover ? COVER_MAX_BYTES : undefined,
      );
    } catch (err: any) {
      // past the general upload limit, the controller reports that limit instead
      if (
        isCover &&
        err?.statusCode === 413 &&
        !preparedFile.multiPartFile.file.truncated
      ) {
        throw new PayloadTooLargeException(
          'Cover image must be 5 MB or smaller',
        );
      }
      throw err;
    }

    let attachment: Attachment = null;
    try {
      attachment = await this.saveAttachment({
        attachmentId,
        preparedFile,
        filePath,
        type,
        diagramType,
        diagramPublishId,
        diagramId: previous?.diagramId ?? previous?.id,
        userId,
        spaceId,
        workspaceId,
        pageId,
        templateId,
      });
    } catch (err) {
      const saved = await findPublished();
      if (saved?.id !== attachmentId) {
        await this.storageService.delete(filePath);
        if (saved) return { attachment: saved, created: false };
        throw err;
      }
      // The insert committed before its acknowledgement was lost.
      attachment = saved;
    }

    try {
      // a cover upload that never becomes the cover is deleted too
      if (type === AttachmentType.PageCover) {
        await queueCoverCleanup(this.attachmentQueue, {
          pageId,
          attachmentId: attachment.id,
        });
      }

      // Only index PDF, DOCX and TXT files
      if (
        !templateId &&
        ['.pdf', '.docx', '.txt'].includes(attachment.fileExt.toLowerCase())
      ) {
        await this.queueIndexContent(attachmentId);
      }
    } catch (err) {
      this.logger.error(err);
    }

    return { attachment, created: true };
  }

  async uploadImage(
    filePromise: Promise<MultipartFile>,
    type:
      | AttachmentType.Avatar
      | AttachmentType.WorkspaceIcon
      | AttachmentType.SpaceIcon,
    userId: string,
    workspaceId: string,
    spaceId?: string,
  ) {
    const preparedFile: PreparedFile = await prepareFile(filePromise);
    validateFileType(preparedFile.fileExtension, validImageExtensions);

    preparedFile.fileName = uuid4() + preparedFile.fileExtension;

    const filePath = `${getAttachmentFolderPath(type, workspaceId)}/${preparedFile.fileName}`;

    await this.uploadToDrive(filePath, preparedFile.buffer);

    let attachment: Attachment = null;
    let oldFileName: string = null;

    try {
      await executeTx(this.db, async (trx) => {
        attachment = await this.saveAttachment({
          preparedFile,
          filePath,
          type,
          userId,
          workspaceId,
          trx,
        });

        if (type === AttachmentType.Avatar) {
          const user = await this.userRepo.findById(userId, workspaceId, {
            trx,
          });

          oldFileName = user.avatarUrl;

          await this.userRepo.updateUser(
            { avatarUrl: preparedFile.fileName },
            userId,
            workspaceId,
            trx,
          );
        } else if (type === AttachmentType.WorkspaceIcon) {
          const workspace = await this.workspaceRepo.findById(workspaceId, {
            trx,
          });

          oldFileName = workspace.logo;

          await this.workspaceRepo.updateWorkspace(
            { logo: preparedFile.fileName },
            workspaceId,
            trx,
          );
        } else if (type === AttachmentType.SpaceIcon && spaceId) {
          const space = await this.spaceRepo.findById(spaceId, workspaceId, {
            trx,
          });

          oldFileName = space.logo;

          await this.spaceRepo.updateSpace(
            { logo: preparedFile.fileName },
            spaceId,
            workspaceId,
            trx,
          );
        } else {
          throw new BadRequestException(`Image upload aborted.`);
        }
      });
    } catch (err) {
      // delete uploaded file on db update failure
      await this.deleteRedundantFile(filePath);
      throw new BadRequestException('Failed to upload image');
    }

    if (oldFileName && !oldFileName.toLowerCase().startsWith('http')) {
      // delete old avatar or logo
      const oldFilePath =
        getAttachmentFolderPath(type, workspaceId) + '/' + oldFileName;
      await this.deleteRedundantFile(oldFilePath);
    }

    return attachment;
  }

  async deleteRedundantFile(filePath: string) {
    try {
      await this.storageService.delete(filePath);
      await this.attachmentRepo.deleteAttachmentByFilePath(filePath);
    } catch (error) {
      this.logger.error('deleteRedundantFile', error);
    }
  }

  async deleteAttachment(attachment: Attachment) {
    const isDiagram =
      attachment.type === AttachmentType.File &&
      !!attachment.diagramType &&
      !attachment.aiChatId;
    try {
      await this.storageService.delete(attachment.filePath);
    } catch (err) {
      if (
        !isDiagram ||
        this.storageService.getDriverName() !== StorageOption.AZURE
      ) {
        throw err;
      }
      // Azure rejects deletes when an earlier attempt already removed the SVG.
      const exists = await this.storageService
        .exists(attachment.filePath)
        .catch(() => undefined);
      if (exists !== false) throw err;
    }
    if (isDiagram && attachment.diagramId) {
      return this.attachmentRepo.deleteDiagramRevision(attachment.id);
    }
    await this.attachmentRepo.deleteAttachmentById(attachment.id);
  }

  async uploadToDrive(filePath: string, fileContent: Buffer | Readable) {
    try {
      await this.storageService.upload(filePath, fileContent);
    } catch (err) {
      this.logger.error('Error uploading file to drive:', err);
      throw new BadRequestException('Error uploading file to drive');
    }
  }

  async saveAttachment(opts: {
    attachmentId?: string;
    preparedFile: PreparedFile;
    filePath: string;
    type: AttachmentType;
    diagramType?: DiagramType | null;
    diagramId?: string;
    diagramPublishId?: string;
    userId: string;
    workspaceId: string;
    pageId?: string;
    templateId?: string;
    spaceId?: string;
    trx?: KyselyTransaction;
  }): Promise<Attachment> {
    const {
      attachmentId,
      preparedFile,
      filePath,
      type,
      userId,
      workspaceId,
      pageId,
      templateId,
      spaceId,
      trx,
    } = opts;
    return this.attachmentRepo.insertAttachment(
      {
        id: attachmentId,
        type: type,
        diagramType: opts.diagramType ?? null,
        diagramId: opts.diagramId,
        diagramPublishId: opts.diagramPublishId,
        filePath: filePath,
        fileName: preparedFile.fileName,
        fileSize: preparedFile.fileSize,
        mimeType: preparedFile.mimeType,
        fileExt: preparedFile.fileExtension,
        creatorId: userId,
        workspaceId: workspaceId,
        pageId: pageId,
        templateId: templateId,
        spaceId: spaceId,
      },
      trx,
    );
  }

  async handleDeleteAiChatAttachments(aiChatId: string) {
    try {
      const attachments = await this.attachmentRepo.findByAiChatId(aiChatId);
      if (!attachments || attachments.length === 0) {
        return;
      }

      await Promise.all(
        attachments.map(async (attachment) => {
          try {
            await this.storageService.delete(attachment.filePath);
            await this.attachmentRepo.deleteAttachmentById(attachment.id);
          } catch (err) {
            this.logger.log(
              `DeleteAiChatAttachments: failed to delete attachment ${attachment.id}:`,
              err,
            );
          }
        }),
      );
    } catch (err) {
      throw err;
    }
  }

  async handleDeleteTemplateAttachments(templateId: string) {
    const attachments = await this.attachmentRepo.findByTemplateId(templateId);
    if (!attachments || attachments.length === 0) {
      return;
    }

    await Promise.all(
      attachments.map(async (attachment) => {
        try {
          await this.storageService.delete(attachment.filePath);
          await this.attachmentRepo.deleteAttachmentById(attachment.id);
        } catch (err) {
          this.logger.error(
            `DeleteTemplateAttachments: failed to delete attachment ${attachment.id}:`,
            err,
          );
        }
      }),
    );
  }

  async copyAttachmentsToPage(
    attachments: Attachment[],
    idMap: Map<string, string>,
    page: { id: string; spaceId: string },
    creatorId: string,
  ): Promise<void> {
    for (const source of attachments) {
      const newId = idMap.get(source.id);
      if (!newId) {
        continue;
      }

      try {
        const newPath = source.filePath.replace(source.id, newId);
        await this.storageService.copy(source.filePath, newPath);

        await this.attachmentRepo.insertAttachment({
          id: newId,
          type: source.type,
          diagramType: source.diagramType,
          filePath: newPath,
          fileName: source.fileName,
          fileSize: source.fileSize,
          mimeType: source.mimeType,
          fileExt: source.fileExt,
          creatorId,
          workspaceId: source.workspaceId,
          pageId: page.id,
          spaceId: page.spaceId,
        });

        if (['.pdf', '.docx', '.txt'].includes(source.fileExt.toLowerCase())) {
          await this.queueIndexContent(newId);
        }
      } catch (err) {
        this.logger.error(
          `Failed to copy template attachment ${source.id} to page ${page.id}`,
          err,
        );
      }
    }
  }

  private async queueIndexContent(attachmentId: string) {
    await this.attachmentQueue.add(
      QueueJob.ATTACHMENT_INDEX_CONTENT,
      { attachmentId },
      {
        attempts: 2,
        backoff: {
          type: 'exponential',
          delay: 10000,
        },
      },
    );
  }

  async handleDeleteSpaceAttachments(
    space: Pick<Space, 'id' | 'workspaceId' | 'logo'>,
  ) {
    const spaceId = space.id;
    // icon rows carry no spaceId, so the lookup below misses them
    if (space.logo && !space.logo.toLowerCase().startsWith('http')) {
      await this.deleteRedundantFile(
        `${getAttachmentFolderPath(AttachmentType.SpaceIcon, space.workspaceId)}/${space.logo}`,
      );
    }

    try {
      const attachments = await this.attachmentRepo.findBySpaceId(spaceId);
      if (!attachments || attachments.length === 0) {
        return;
      }

      const failedDeletions = [];

      await Promise.all(
        attachments.map(async (attachment) => {
          try {
            await this.storageService.delete(attachment.filePath);
            await this.attachmentRepo.deleteAttachmentById(attachment.id);
          } catch (err) {
            failedDeletions.push(attachment.id);
            this.logger.log(
              `DeleteSpaceAttachments: failed to delete attachment ${attachment.id}:`,
              err,
            );
          }
        }),
      );

      if (failedDeletions.length === attachments.length) {
        throw new Error(
          `Failed to delete any attachments for spaceId: ${spaceId}`,
        );
      }
    } catch (err) {
      throw err;
    }
  }

  async handleDeleteUserAvatars(userId: string) {
    try {
      const userAvatars = await this.db
        .selectFrom('attachments')
        .select(['id', 'filePath'])
        .where('creatorId', '=', userId)
        .where('type', '=', AttachmentType.Avatar)
        .execute();

      if (!userAvatars || userAvatars.length === 0) {
        return;
      }

      await Promise.all(
        userAvatars.map(async (attachment) => {
          try {
            await this.storageService.delete(attachment.filePath);
            await this.attachmentRepo.deleteAttachmentById(attachment.id);
          } catch (err) {
            this.logger.log(
              `DeleteUserAvatar: failed to delete user avatar ${attachment.id}:`,
              err,
            );
          }
        }),
      );
    } catch (err) {
      throw err;
    }
  }

  async handleDeleteUnusedCover(opts: {
    pageId: string;
    attachmentId: string;
  }): Promise<void> {
    const { pageId, attachmentId } = opts;
    const attachment = await this.attachmentRepo.findById(attachmentId);
    if (
      !attachment ||
      attachment.type !== AttachmentType.PageCover ||
      attachment.pageId !== pageId
    ) {
      return;
    }

    // deleting a page deletes its attachments too
    const page = await this.pageRepo.findById(pageId, { includeContent: true });
    if (!page) return;

    const stillUsed =
      getCoverAttachmentId(page.coverPhoto) === attachmentId ||
      JSON.stringify(page.content ?? null).includes(attachmentId);
    if (stillUsed) return;

    await this.deleteAttachment(attachment);
  }

  async handleDeletePageAttachments(pageId: string) {
    try {
      // Fetch attachments for this page from database
      const attachments = await this.db
        .selectFrom('attachments')
        .select(['id', 'filePath'])
        .where('pageId', '=', pageId)
        .execute();

      if (!attachments || attachments.length === 0) {
        return;
      }

      const failedDeletions = [];

      await Promise.all(
        attachments.map(async (attachment) => {
          try {
            // Delete from storage
            await this.storageService.delete(attachment.filePath);
            // Delete from database
            await this.attachmentRepo.deleteAttachmentById(attachment.id);
          } catch (err) {
            failedDeletions.push(attachment.id);
            this.logger.error(
              `Failed to delete attachment ${attachment.id} for page ${pageId}:`,
              err,
            );
          }
        }),
      );

      if (failedDeletions.length > 0) {
        this.logger.warn(
          `Failed to delete ${failedDeletions.length} attachments for page ${pageId}`,
        );
      }
    } catch (err) {
      this.logger.error(
        `Error in handleDeletePageAttachments for page ${pageId}:`,
        err,
      );
      throw err;
    }
  }

  async removeUserAvatar(user: User) {
    if (user.avatarUrl && !user.avatarUrl.toLowerCase().startsWith('http')) {
      const filePath = `${getAttachmentFolderPath(AttachmentType.Avatar, user.workspaceId)}/${user.avatarUrl}`;
      await this.deleteRedundantFile(filePath);
    }

    await this.userRepo.updateUser(
      { avatarUrl: null },
      user.id,
      user.workspaceId,
    );
  }

  async removeSpaceIcon(spaceId: string, workspaceId: string) {
    const space = await this.spaceRepo.findById(spaceId, workspaceId);

    if (!space) {
      throw new NotFoundException('Space not found');
    }

    if (space.logo && !space.logo.toLowerCase().startsWith('http')) {
      const filePath = `${getAttachmentFolderPath(AttachmentType.SpaceIcon, workspaceId)}/${space.logo}`;
      await this.deleteRedundantFile(filePath);
    }

    await this.spaceRepo.updateSpace({ logo: null }, spaceId, workspaceId);
  }

  async removeWorkspaceIcon(workspace: Workspace) {
    if (workspace.logo && !workspace.logo.toLowerCase().startsWith('http')) {
      const filePath = `${getAttachmentFolderPath(AttachmentType.WorkspaceIcon, workspace.id)}/${workspace.logo}`;
      await this.deleteRedundantFile(filePath);
    }

    await this.workspaceRepo.updateWorkspace({ logo: null }, workspace.id);
  }
}
