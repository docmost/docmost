import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QueueJob, QueueName } from '../../integrations/queue/constants';
import {
  IPageBacklinkJob,
  IPageUpdateNotificationJob,
} from '../../integrations/queue/constants/queue.interface';
import {
  extractMentions,
  extractPageMentions,
  extractInternalLinkSlugIds,
} from '../../common/helpers/prosemirror/utils';
import { PageHistoryRepo } from '@docmost/db/repos/page/page-history.repo';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { InjectKysely } from 'nestjs-kysely';
import type { PageHistory } from '@docmost/db/types/entity.types';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import {
  contributorIds,
  mergeAttributions,
  PageAttribution,
} from '../page-edit-source';
import { WatcherService } from '../../core/watcher/watcher.service';
import { isEmptyParagraphDoc } from '../collaboration.util';
import type { RecordPageHistoryOptions } from './page-history-recorder.types';
import { isSameDocumentContent } from '../content-comparison.util';
import { isSameTitle } from '../../core/page/verification/page-verification-invalidation.utils';

@Injectable()
export class PageHistoryRecorderService {
  private readonly logger = new Logger(PageHistoryRecorderService.name);

  constructor(
    private readonly pageHistoryRepo: PageHistoryRepo,
    private readonly pageRepo: PageRepo,
    @InjectKysely() private readonly db: KyselyDB,
    private readonly watcherService: WatcherService,
    @InjectQueue(QueueName.NOTIFICATION_QUEUE) private notificationQueue: Queue,
    @InjectQueue(QueueName.GENERAL_QUEUE) private generalQueue: Queue,
  ) {}

  // Returns the id of the version holding the page's current title and content.
  async recordPageHistory(
    pageId: string,
    opts: RecordPageHistoryOptions = {},
  ): Promise<string | null> {
    // A conflicting first attempt releases the lock without consuming credits.
    // Compare under lock only if a second edit races the retry.
    const result =
      (await this.saveSnapshot(pageId, opts, 'retry')) ??
      (await this.saveSnapshot(pageId, opts, 'compare'));

    if (!result.page) return result.historyId;
    const { page, historyId, actorIds } = result;
    this.logger.debug(`History created for page: ${pageId}`);

    const mentions = page.content ? extractMentions(page.content) : [];
    const pageMentions = extractPageMentions(mentions);
    const internalLinkSlugIds = page.content
      ? extractInternalLinkSlugIds(page.content)
      : [];

    await this.generalQueue
      .add(QueueJob.PAGE_BACKLINKS, {
        pageId,
        workspaceId: page.workspaceId,
        mentions: pageMentions,
        internalLinkSlugIds,
      } as IPageBacklinkJob)
      .catch((err) => {
        this.logger.error(
          `Failed to queue backlinks for ${pageId}: ${err.message}`,
        );
      });

    if (actorIds.length > 0 && result.notify && !page.deletedAt) {
      await this.notificationQueue
        .add(QueueJob.PAGE_UPDATED, {
          pageId,
          spaceId: page.spaceId,
          workspaceId: page.workspaceId,
          actorIds,
        } as IPageUpdateNotificationJob)
        .catch((err) => {
          this.logger.error(
            `Failed to queue page update notification for ${pageId}: ${err.message}`,
          );
        });
    }

    return historyId;
  }

  async recordBeforeBaseConversion(pageId: string, trx: KyselyTransaction) {
    await this.saveSnapshot(pageId, {}, 'compare', trx);
  }

  private async saveSnapshot(
    pageId: string,
    opts: RecordPageHistoryOptions,
    onConflict: 'retry' | 'compare',
    conversionTrx?: KyselyTransaction,
  ) {
    const prepared = await this.readSnapshot(pageId, conversionTrx);
    if (!prepared) return { historyId: null };

    const save = async (trx: KyselyTransaction) => {
      const locked = await this.pageRepo.findById(pageId, {
        includeRevision: true,
        withLock: true,
        trx,
      });
      if (!locked) return { historyId: null };

      // A verification can insert a version without updating the page. Check
      // the latest id after acquiring the lock, including after a lock wait.
      const lastHistory = await this.pageHistoryRepo.findPageLastHistory(pageId, {
        trx,
      });
      const current =
        locked.revision === prepared.revision &&
        lastHistory?.id === prepared.lastId;
      if (!current && onConflict === 'retry') return null;

      const snapshot = current ? prepared : await this.readSnapshot(pageId, trx);
      if (!snapshot) return { historyId: null };

      const page = { ...locked, content: snapshot.content };
      const attributions = await this.pageRepo.takePendingAttributions(
        pageId,
        trx,
      );
      // Conversion consumes the page edits. A later body save has its own credits.
      if (
        !attributions.length &&
        (conversionTrx || (page.isBase && !opts.allowEmpty))
      ) {
        return { historyId: null };
      }
      const actorIds = contributorIds(attributions, opts.legacyContributorIds);

      if (
        !lastHistory &&
        !opts.allowEmpty &&
        (!page.content || isEmptyParagraphDoc(page.content as any)) &&
        !(actorIds.length && page.title?.trim())
      ) {
        return { historyId: null };
      }

      if (lastHistory && snapshot.unchanged) {
        // Complete split credits only if this version already covers the edit.
        if (
          (lastHistory.attributions === null || opts.legacyContributorIds?.length) &&
          lastHistory.createdAt >= page.updatedAt
        ) {
          await this.completeLegacyAttribution(lastHistory, actorIds, attributions, trx);
        }
        return { historyId: lastHistory.id };
      }

      await this.watcherService.addPageWatchers(
        actorIds,
        pageId,
        page.spaceId,
        page.workspaceId,
        trx,
      );
      const saved = await this.pageHistoryRepo.saveHistory(page, {
        contributorIds: actorIds,
        attributions,
        copyCurrentContent: true,
        trx,
      });
      return { historyId: saved.id, page, actorIds, notify: !!lastHistory };
    };
    return executeTx(this.db, save, conversionTrx);
  }

  private async readSnapshot(pageId: string, trx?: KyselyTransaction) {
    const page = await this.pageHistoryRepo.findHistoryComparison(pageId, trx);
    if (!page) return null;

    return {
      revision: page.revision,
      content: page.content,
      lastId: page.lastId ?? undefined,
      unchanged:
        !!page.lastId &&
        isSameTitle(page.lastTitle, page.title) &&
        isSameDocumentContent(page.lastContent, page.content),
    };
  }

  private async completeLegacyAttribution(
    history: PageHistory,
    actorIds: string[],
    attributions: PageAttribution[],
    trx: KyselyTransaction,
  ) {
    const previous = new Set(history.contributorIds ?? []);
    const missing = actorIds.filter((id) => !previous.has(id));
    if (!missing.length && !attributions.length) return;

    await this.watcherService.addPageWatchers(
      missing,
      history.pageId,
      history.spaceId,
      history.workspaceId,
      trx,
    );
    await this.pageHistoryRepo.updateAttributions(
      history.id,
      [...previous, ...missing],
      mergeAttributions(history.attributions, attributions),
      trx,
    );
  }
}
