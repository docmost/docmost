import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CreateShareDto, ShareInfoDto, UpdateShareDto } from './dto/share.dto';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { nanoIdGen } from '../../common/helpers';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { TokenService } from '../auth/services/token.service';
import type { SharedAttachmentSource } from '../auth/dto/jwt-payload';
import { withoutTemplatePlaceholders } from '@docmost/editor-ext';
import { jsonToNode } from '../../collaboration/collaboration.util';
import {
  getAttachmentIds,
  getProsemirrorContent,
  isAttachmentNode,
  removeMarkTypeFromDoc,
} from '../../common/helpers/prosemirror/utils';
import { Node } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { ShareRepo } from '@docmost/db/repos/share/share.repo';
import { pageShareQuery } from '@docmost/db/repos/share/page-share-query';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import {
  isPublicSharingAllowed,
  updateAttachmentAttr,
  updateAttachmentUrl,
} from './share.util';
import { Page, Workspace } from '@docmost/db/types/entity.types';
import { HtmlBlockRepo } from '@docmost/db/repos/html-block/html-block.repo';
import { isHtmlBlocksEnabled } from '../../common/helpers/prosemirror/html-block.utils';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { getCoverAttachmentId } from '../page/page-cover.utils';
import { validate as isValidUUID } from 'uuid';
import { TransclusionService } from '../page/transclusion/transclusion.service';
import { TransclusionLookup } from '../page/transclusion/transclusion.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';

@Injectable()
export class ShareService {
  private readonly logger = new Logger(ShareService.name);

  constructor(
    private readonly shareRepo: ShareRepo,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    @InjectKysely() private readonly db: KyselyDB,
    private readonly tokenService: TokenService,
    private readonly transclusionService: TransclusionService,
    private readonly htmlBlockRepo: HtmlBlockRepo,
    private readonly environmentService: EnvironmentService,
  ) {}

  async getShares(userId: string, pagination: PaginationOptions) {
    const result = await this.shareRepo.getShares(userId, pagination);
    const accessiblePageIds = new Set(
      await this.pagePermissionRepo.filterAccessiblePageIds({
        pageIds: result.items.map((share) => share.pageId),
        userId,
      }),
    );
    result.items = result.items.filter((share) =>
      accessiblePageIds.has(share.pageId),
    );
    return result;
  }

  async getShareTree(shareId: string, workspaceId: string) {
    const share = await this.shareRepo.findById(shareId);
    if (!share || share.workspaceId !== workspaceId) {
      throw new NotFoundException('Share not found');
    }

    const isRestricted = await this.pagePermissionRepo.hasRestrictedAncestor(
      share.pageId,
    );
    if (isRestricted) {
      throw new NotFoundException('Share not found');
    }

    if (share.includeSubPages) {
      const pageTree =
        await this.pageRepo.getPageAndDescendantsExcludingRestricted(
          share.pageId,
          { includeContent: false },
        );

      return { share, pageTree };
    } else {
      return { share, pageTree: [] };
    }
  }

  async createShare(opts: {
    authUserId: string;
    workspaceId: string;
    page: Page;
    createShareDto: CreateShareDto;
  }) {
    const { authUserId, workspaceId, page, createShareDto } = opts;

    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx) => {
          // The first share has no row to lock. Lock the page, then read the
          // share in a fresh snapshot after any concurrent creator commits.
          const current = await this.pageRepo.findById(page.id, {
            withLock: true,
            trx,
          });
          if (
            !current ||
            current.deletedAt ||
            current.workspaceId !== workspaceId ||
            current.spaceId !== page.spaceId
          ) {
            throw new NotFoundException('Page not found');
          }

          const existing = await this.shareRepo.findByPageId(page.id, { trx });
          if (existing) return existing;

          return this.shareRepo.insertShare(
            {
              key: nanoIdGen().toLowerCase(),
              pageId: page.id,
              includeSubPages: createShareDto.includeSubPages ?? false,
              searchIndexing: createShareDto.searchIndexing ?? false,
              creatorId: authUserId,
              spaceId: page.spaceId,
              workspaceId,
            },
            trx,
          );
        });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(err);
      throw new BadRequestException('Failed to share page');
    }
  }

  async updateShare(shareId: string, updateShareDto: UpdateShareDto) {
    try {
      return this.shareRepo.updateShare(
        {
          includeSubPages: updateShareDto.includeSubPages,
          searchIndexing: updateShareDto.searchIndexing,
        },
        shareId,
      );
    } catch (err) {
      this.logger.error(err);
      throw new BadRequestException('Failed to update share');
    }
  }

  async getSharedPage(
    dto: ShareInfoDto,
    workspaceId: string,
    opts?: { includeContent?: boolean },
  ) {
    //TODO: we should resolve the page from the share id
    if (!dto.pageId) throw new NotFoundException('Shared page not found');

    const share = await this.getShareForPage(dto.pageId, workspaceId);

    if (!share) {
      throw new NotFoundException('Shared page not found');
    }

    const includeContent = opts?.includeContent !== false;
    const page = includeContent
      ? await this.pageRepo.findById(dto.pageId, {
          includeContent: true,
          includeCreator: true,
        })
      : await this.pageRepo.findById(dto.pageId);

    if (!page || page.deletedAt) {
      throw new NotFoundException('Shared page not found');
    }

    // Block access to restricted pages
    const isRestricted = await this.pagePermissionRepo.hasRestrictedAncestor(
      page.id,
    );
    if (isRestricted) {
      throw new NotFoundException('Shared page not found');
    }

    if (includeContent) {
      const source = { type: 'page-share', shareId: share.id } as const;
      page.content = await this.updatePublicAttachments(page, source);
      page.coverPhoto = await this.updatePublicCoverPhoto(page, source);
    }

    return { page, share };
  }

  async getShareForPage(pageId: string, workspaceId: string) {
    const share = await pageShareQuery(this.db, pageId, workspaceId)
      .innerJoin('pages as p', 'p.id', 's.pageId')
      .select([
        'p.id',
        'p.slugId',
        'p.title',
        'p.icon',
        's.level',
        's.id as shareId',
        's.key as shareKey',
        's.includeSubPages',
        's.searchIndexing',
        's.creatorId',
        's.spaceId',
        's.workspaceId',
        's.createdAt',
      ])
      // Show the setting that applies when duplicate shares disagree.
      .orderBy((eb) => eb('s.includeSubPages', 'is', true), 'desc')
      .orderBy('s.id')
      .limit(1)
      .executeTakeFirst();

    if (!share) return undefined;

    return {
      id: share.shareId,
      key: share.shareKey,
      includeSubPages: share.includeSubPages,
      searchIndexing: share.searchIndexing,
      pageId: share.id,
      creatorId: share.creatorId,
      spaceId: share.spaceId,
      workspaceId: share.workspaceId,
      createdAt: share.createdAt,
      level: share.level,
      sharedPage: {
        id: share.id,
        slugId: share.slugId,
        title: share.title,
        icon: share.icon,
      },
    };
  }

  async getShareAncestorPage(
    ancestorPageId: string,
    childPageId: string,
  ): Promise<any> {
    let ancestor = null;
    try {
      ancestor = await this.db
        .withRecursive('page_ancestors', (db) =>
          db
            .selectFrom('pages')
            .select([
              'id',
              'slugId',
              'title',
              'parentPageId',
              'spaceId',
              (eb) =>
                eb
                  .case()
                  .when(eb.ref('id'), '=', ancestorPageId)
                  .then(true)
                  .else(false)
                  .end()
                  .as('found'),
            ])
            .where(isValidUUID(childPageId) ? 'id' : 'slugId', '=', childPageId)
            .unionAll((exp) =>
              exp
                .selectFrom('pages as p')
                .select([
                  'p.id',
                  'p.slugId',
                  'p.title',
                  'p.parentPageId',
                  'p.spaceId',
                  (eb) =>
                    eb
                      .case()
                      .when(eb.ref('p.id'), '=', ancestorPageId)
                      .then(true)
                      .else(false)
                      .end()
                      .as('found'),
                ])
                .innerJoin('page_ancestors as pa', 'pa.parentPageId', 'p.id')
                // Continue recursing only when the target ancestor hasn't been found on that branch.
                .where('pa.found', '=', false),
            ),
        )
        .selectFrom('page_ancestors')
        .selectAll()
        .where('found', '=', true)
        .limit(1)
        .executeTakeFirst();
    } catch (err) {
      // empty
    }

    return ancestor;
  }

  /**
   * Resolve transclusion content for a public share viewer. Each requested
   * source page must itself be reachable via the share graph (its own share
   * or a shared ancestor with `includeSubPages`), in the same workspace as
   * the requesting share, with sharing allowed and no restricted ancestors.
   * Sources that don't qualify come back as `no_access` so the editor renders
   * the existing placeholder. The viewer's personal permissions are
   * intentionally ignored — share-served content is gated only by the share
   * graph.
   */
  async lookupTransclusionForShare(
    shareId: string,
    references: Array<{ sourcePageId: string; transclusionId: string }>,
    workspaceId: string,
  ): Promise<{ items: TransclusionLookup[] }> {
    const share = await this.shareRepo.findById(shareId);
    if (!share || share.workspaceId !== workspaceId) {
      throw new NotFoundException('Share not found');
    }
    const sharingAllowed = await this.isSharingAllowed(
      workspaceId,
      share.spaceId,
    );
    if (!sharingAllowed) {
      throw new NotFoundException('Share not found');
    }

    const candidatePageIds = Array.from(
      new Set(references.map((r) => r.sourcePageId)),
    );

    // TODO: Reduce DB round trips at scale by replacing the per-page chain
    // with bulk repo methods that take all candidate pageIds at once:
    //   - shareRepo.getSharesForPages(pageIds, workspaceId): Map<pageId, share>
    //   - pagePermissionRepo.filterRestrictedPageIds(pageIds): Set<pageId>
    //   - isSharingAllowed for the distinct spaceIds in one query
    // Brings per-request trip count from ~2N+1 (parallel) to 3 (constant)
    // for N unique candidate pages. Worth doing if profiling ever flags it.

    // Most candidates will share the host share's space, so cache by spaceId
    // and seed with the host space we just verified. Stores in-flight
    // promises so concurrent chains de-dupe at the request boundary.
    const sharingAllowedCache = new Map<string, Promise<boolean>>();
    sharingAllowedCache.set(share.spaceId, Promise.resolve(true));
    const isSharingAllowedFor = (spaceId: string) => {
      const cached = sharingAllowedCache.get(spaceId);
      if (cached) return cached;
      const p = this.isSharingAllowed(workspaceId, spaceId);
      sharingAllowedCache.set(spaceId, p);
      return p;
    };

    // Per-page chains run in parallel; wall time is the slowest chain, not
    // the sum. Each chain still does its 2–3 queries sequentially because
    // each step gates the next.
    const sourceShares = new Map<string, string>();
    await Promise.all(
      candidatePageIds.map(async (pageId) => {
        const sourceShare = await this.getShareForPage(pageId, workspaceId);
        if (!sourceShare) return;
        if (!(await isSharingAllowedFor(sourceShare.spaceId))) return;
        const restricted =
          await this.pagePermissionRepo.hasRestrictedAncestor(pageId);
        if (!restricted) sourceShares.set(pageId, sourceShare.id);
      }),
    );

    const { items } = await this.transclusionService.lookupWithAccessSet(
      references,
      new Set(sourceShares.keys()),
      workspaceId,
    );

    return {
      items: await this.sanitizeTransclusionItemsForPublic(
        items,
        workspaceId,
        (pageId) => ({ type: 'page-share', shareId: sourceShares.get(pageId) }),
      ),
    };
  }

  /** Same share-graph rule as lookupTransclusionForShare; template-owned rows are never public. */
  async getHtmlBlockForShare(
    shareId: string,
    htmlBlockId: string,
    workspace: Workspace,
  ) {
    const share = await this.shareRepo.findById(shareId);
    if (!share || share.workspaceId !== workspace.id) {
      throw new NotFoundException('HTML block not found');
    }

    if (
      !isHtmlBlocksEnabled({
        settings: workspace.settings,
        disabledOnServer: this.environmentService.isDisableHtmlBlocks(),
      })
    ) {
      throw new ForbiddenException('HTML blocks are disabled in this workspace');
    }

    if (!(await this.isSharingAllowed(workspace.id, share.spaceId))) {
      throw new NotFoundException('HTML block not found');
    }

    const block = await this.htmlBlockRepo.findById(htmlBlockId, workspace.id);
    if (!block?.pageId) {
      throw new NotFoundException('HTML block not found');
    }

    const pageShare = await this.getShareForPage(block.pageId, workspace.id);
    if (!pageShare) {
      throw new NotFoundException('HTML block not found');
    }

    if (
      pageShare.spaceId !== share.spaceId &&
      !(await this.isSharingAllowed(workspace.id, pageShare.spaceId))
    ) {
      throw new NotFoundException('HTML block not found');
    }

    if (await this.pagePermissionRepo.hasRestrictedAncestor(block.pageId)) {
      throw new NotFoundException('HTML block not found');
    }

    return {
      id: block.id,
      pageId: block.pageId,
      templateId: null,
      content: block.content,
      revision: block.revision,
      createdAt: block.createdAt,
    };
  }

  async isSharingAllowed(
    workspaceId: string,
    spaceId: string,
  ): Promise<boolean> {
    const result = await this.db
      .selectFrom('workspaces')
      .innerJoin('spaces', 'spaces.workspaceId', 'workspaces.id')
      .select([
        'workspaces.settings as workspaceSettings',
        'spaces.settings as spaceSettings',
      ])
      .where('workspaces.id', '=', workspaceId)
      .where('spaces.id', '=', spaceId)
      .where('spaces.deletedAt', 'is', null)
      .executeTakeFirst();

    if (!result) return false;

    return isPublicSharingAllowed(
      result.workspaceSettings,
      result.spaceSettings,
    );
  }

  async updatePublicAttachments(
    page: Page,
    source: SharedAttachmentSource,
  ): Promise<any> {
    const doc = await this.prepareContentForShare(
      page.content,
      page.id,
      page.workspaceId,
      source,
    );
    return doc.toJSON();
  }

  async updatePublicCoverPhoto(
    page: Page,
    source: SharedAttachmentSource,
  ): Promise<string | null> {
    const attachmentId = getCoverAttachmentId(page.coverPhoto);
    if (!attachmentId) return page.coverPhoto;

    const token = await this.tokenService.generateAttachmentToken({
      attachmentId,
      pageId: page.id,
      workspaceId: page.workspaceId,
      source,
    });
    return updateAttachmentUrl(page.coverPhoto, token);
  }

  /**
   * Sanitization tail shared by every public transclusion surface: tokenize
   * each content item against its source page, then hide lookup misses.
   */
  async sanitizeTransclusionItemsForPublic(
    items: TransclusionLookup[],
    workspaceId: string,
    sourceForPage: (pageId: string) => SharedAttachmentSource,
  ): Promise<TransclusionLookup[]> {
    const tokenized = await Promise.all(
      items.map(async (item) => {
        if ('status' in item) return item;
        const doc = await this.prepareContentForShare(
          item.content,
          item.sourcePageId,
          workspaceId,
          sourceForPage(item.sourcePageId),
        );
        return { ...item, content: doc.toJSON() };
      }),
    );

    // Collapse not_found to no_access so hidden sources are indistinguishable from missing ids.
    return tokenized.map((item) =>
      'status' in item && item.status === 'not_found'
        ? {
            sourcePageId: item.sourcePageId,
            transclusionId: item.transclusionId,
            status: 'no_access' as const,
          }
        : item,
    );
  }

  /**
   * Prepare a ProseMirror JSON doc for delivery to a public share viewer.
   * Prepares attachments and removes private editor metadata.
   *
   * 1. Mint a per-attachment public token scoped to `attachmentOwnerPageId`
   *    and rewrite each attachment node's `src`/`url` to the public form
   *    (`/files/public/...?jwt=`). The receiver enforces
   *    `attachment.pageId === token.pageId`, which is why the owner page id
   *    has to be passed in explicitly: the host page for direct shared
   *    content, the source page for transcluded source-block content
   *    (attachments in a sync block were uploaded onto the source page).
   *
   * 2. Remove private page queries, template instructions and `comment` marks from the
   *    surrounding page content.
   *
   * Both share-content paths — the host page (`updatePublicAttachments`) and
   * the share-scoped transclusion lookup (`lookupTransclusionForShare`) —
   * call into this single helper so the two paths can never drift on
   * sanitization rules.
   */
  private async prepareContentForShare(
    content: unknown,
    attachmentOwnerPageId: string,
    workspaceId: string,
    source: SharedAttachmentSource,
  ): Promise<Node> {
    const pmJson = getProsemirrorContent(content);
    const attachmentIds = getAttachmentIds(pmJson);

    const tokenMap = new Map<string, string>();
    await Promise.all(
      attachmentIds.map(async (attachmentId: string) => {
        const token = await this.tokenService.generateAttachmentToken({
          attachmentId,
          pageId: attachmentOwnerPageId,
          workspaceId,
          source,
        });
        tokenMap.set(attachmentId, token);
      }),
    );

    const doc = jsonToNode(pmJson);
    const tr = new Transform(doc);
    doc.descendants((node: Node, pos: number) => {
      if (
        node.type.name === 'recentlyUpdated' ||
        node.type.name === 'itemsByLabel'
      ) {
        const from = tr.mapping.map(pos);
        tr.delete(from, from + node.nodeSize);
        return false;
      }
      if (!isAttachmentNode(node.type.name)) return;
      const token = tokenMap.get(node.attrs.attachmentId);
      if (!token) return;
      updateAttachmentAttr(node, 'src', token);
      updateAttachmentAttr(node, 'url', token);
    });

    const publicDoc = tr.doc.copy(withoutTemplatePlaceholders(tr.doc.content));
    return removeMarkTypeFromDoc(publicDoc, 'comment');
  }
}
