import { Module } from '@nestjs/common';
import { WorkspaceService } from './services/workspace.service';
import { WorkspaceController } from './controllers/workspace.controller';
import { SpaceModule } from '../space/space.module';
import { WorkspaceInvitationService } from './services/workspace-invitation.service';
import { WorkspaceSeatService } from './services/workspace-seat.service';
import { TokenModule } from '../auth/token.module';
import { IntegrationModule } from '../integration/integration.module';

@Module({
  imports: [SpaceModule, TokenModule, IntegrationModule],
  controllers: [WorkspaceController],
  providers: [
    WorkspaceService,
    WorkspaceInvitationService,
    WorkspaceSeatService,
  ],
  exports: [WorkspaceService, WorkspaceSeatService],
})
export class WorkspaceModule {}
