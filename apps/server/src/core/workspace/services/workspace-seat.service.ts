import { BadRequestException, Injectable } from '@nestjs/common';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { LicenseCheckService } from '../../../integrations/environment/license-check.service';
import { NO_FREE_SEATS_MESSAGE } from '../workspace.constants';
import { seatLimitReachedMessage } from '../workspace.util';

@Injectable()
export class WorkspaceSeatService {
  constructor(
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly licenseCheckService: LicenseCheckService,
  ) {}

  async assertSeatsAvailable(workspaceId: string): Promise<void> {
    const usage = await this.getSeatUsage(workspaceId);
    if (usage && usage.activeMembers >= usage.limit) {
      throw new BadRequestException(
        seatLimitReachedMessage(usage.limit, usage.activeMembers),
      );
    }
  }

  async assertSeatForNewMember(workspaceId: string): Promise<void> {
    const usage = await this.getSeatUsage(workspaceId);
    if (usage && usage.activeMembers >= usage.limit) {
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
    return { limit, activeMembers };
  }
}
