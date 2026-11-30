import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { LicenseCheckService } from '../../../integrations/environment/license-check.service';
import { NO_FREE_SEATS_MESSAGE } from '../workspace.constants';
import { seatLimitReachedMessage } from '../workspace.util';

@Injectable()
export class WorkspaceSeatService {
  constructor(
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly licenseCheckService: LicenseCheckService,
    @InjectKysely() private readonly db: KyselyDB,
  ) {}

  async assertSeatsAvailable(
    workspaceId: string,
    adding: number,
  ): Promise<void> {
    const usage = await this.getSeatUsage(workspaceId);
    if (!usage) return;

    const used = usage.activeMembers + usage.liveInvitations;
    if (used + adding > usage.limit) {
      throw new BadRequestException(seatLimitReachedMessage(usage.limit, used));
    }
  }

  async assertSeatForNewMember(
    workspaceId: string,
    invited: boolean,
  ): Promise<void> {
    const usage = await this.getSeatUsage(workspaceId);
    if (!usage) return;

    const used = invited
      ? usage.activeMembers
      : usage.activeMembers + usage.liveInvitations;
    if (used + 1 > usage.limit) {
      throw new BadRequestException(NO_FREE_SEATS_MESSAGE);
    }
  }

  async refreshSeatUsage(workspaceId: string): Promise<void> {
    const licenseKey = await this.workspaceRepo.findLicenseKeyById(workspaceId);
    if (!licenseKey) return;

    await this.licenseCheckService.refreshSeatUsage(licenseKey);
  }

  private async getSeatUsage(workspaceId: string) {
    const licenseKey = await this.workspaceRepo.findLicenseKeyById(workspaceId);
    const limit = this.licenseCheckService.getHardSeatLimit(licenseKey);
    if (limit === null) return null;

    const activeMembers =
      await this.workspaceRepo.getActiveUserCount(workspaceId);
    const row = await this.db
      .selectFrom('workspaceInvitations')
      .select((eb) => eb.fn.countAll().as('count'))
      .where('workspaceId', '=', workspaceId)
      .where('expiresAt', '>', new Date())
      .executeTakeFirst();

    return { limit, activeMembers, liveInvitations: Number(row?.count ?? 0) };
  }
}
