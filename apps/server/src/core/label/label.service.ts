import { Injectable, NotFoundException } from '@nestjs/common';
import { Label, Page } from '@docmost/db/types/entity.types';
import { LabelRepo, LabelType } from '@docmost/db/repos/label/label.repo';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { WsService } from '../../ws/ws.service';
import { normalizeLabelName } from './utils';
import { EventEmitter2 } from "@nestjs/event-emitter";
import { EventName } from "src/common/events/event.contants";

@Injectable()
export class LabelService {
  constructor(
    private readonly labelRepo: LabelRepo,
    private readonly eventEmitter: EventEmitter2,
    private readonly ws: WsService,
    @InjectKysely() private readonly db: KyselyDB,
  ) {}

  async addLabelsToPage(
    page: Pick<Page, 'id' | 'spaceId' | 'workspaceId'>,
    names: string[],
  ): Promise<Label[]> {
    const { id: pageId, workspaceId } = page;
    const attached: Label[] = [];
    await executeTx(this.db, async (trx) => {
      // one order for all calls, so parallel ones sharing labels don't deadlock
      for (const name of names.map(normalizeLabelName).sort()) {
        const label = await this.labelRepo.findOrCreate(
          name,
          workspaceId,
          LabelType.PAGE,
          trx,
        );
        await this.labelRepo.addLabelToPage(pageId, label.id, trx);
        attached.push(label);
      }
    });

    this.notifyPageLabelsChanged(page);

    return attached;
  }

  async removeLabelFromPage(
    page: Pick<Page, 'id' | 'spaceId' | 'workspaceId'>,
    labelId: string,
  ): Promise<void> {
    await executeTx(this.db, async (trx) => {
      const label = await this.labelRepo.findById(labelId, trx);
      if (!label || label.workspaceId !== page.workspaceId) {
        throw new NotFoundException('Label not found');
      }

      await this.detachLabel(page, labelId, trx);
    });

    this.notifyPageLabelsChanged(page);
  }

  async removeLabelsFromPage(
    page: Pick<Page, 'id' | 'spaceId' | 'workspaceId'>,
    names: string[],
  ): Promise<void> {
    await executeTx(this.db, async (trx) => {
      // locked, so a label being added to another page isn't deleted as unused
      const labels = await this.labelRepo.findByNamesAndWorkspace(
        names,
        page.workspaceId,
        LabelType.PAGE,
        { withLock: true, trx },
      );
      for (const label of labels) {
        await this.detachLabel(page, label.id, trx);
      }
    });

    this.notifyPageLabelsChanged(page);
  }

  private async detachLabel(
    page: Pick<Page, 'id' | 'workspaceId'>,
    labelId: string,
    trx: KyselyTransaction,
  ): Promise<void> {
    const { id: pageId, workspaceId } = page;
    await this.labelRepo.removeLabelFromPage(pageId, labelId, workspaceId, trx);

    const count = await this.labelRepo.getLabelPageCount(
      labelId,
      workspaceId,
      trx,
    );
    if (count === 0) {
      await this.labelRepo.deleteLabel(labelId, workspaceId, trx);
    }
  }

  private notifyPageLabelsChanged(
    page: Pick<Page, 'id' | 'spaceId' | 'workspaceId'>,
  ) {
    this.eventEmitter.emit(EventName.PAGE_UPDATED, {
      pageIds: [page.id],
      workspaceId: page.workspaceId,
    });
    void this.ws.emitPageEvent(page.spaceId, page.id, {
      operation: 'invalidate',
      entity: ['page-labels'],
      id: page.id,
      spaceId: page.spaceId,
    });
  }

  async getPageLabels(pageId: string, pagination: PaginationOptions) {
    return this.labelRepo.findLabelsByPageId(pageId, pagination);
  }

  async getLabels(
    workspaceId: string,
    userId: string,
    type: LabelType,
    pagination: PaginationOptions,
  ) {
    return this.labelRepo.findLabels(workspaceId, userId, type, pagination);
  }

  async findPagesByLabel(
    labelId: string,
    userId: string,
    opts: {
      spaceId?: string;
      query?: string;
      pagination: PaginationOptions;
    },
  ) {
    return this.labelRepo.findPagesByLabelId(labelId, userId, opts);
  }

  async getLabelInfo(
    name: string,
    type: LabelType,
    workspaceId: string,
    userId: string,
    spaceId?: string,
  ) {
    const normalized = normalizeLabelName(name);
    const label = await this.labelRepo.findByNameAndWorkspace(
      normalized,
      workspaceId,
      type,
    );

    // Uniform response shape.
    // We don't want to expose whether the label row exists
    const usageCount = label
      ? await this.labelRepo.getLabelPageCountForUser(label.id, userId, spaceId)
      : 0;

    return {
      name: normalized,
      usageCount,
    };
  }
}
