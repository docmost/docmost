import { Module } from '@nestjs/common';
import { SpaceService } from './services/space.service';
import { SpaceController } from './space.controller';
import { SpaceMemberService } from './services/space-member.service';
import { SpaceTrashCleanupService } from './services/space-trash-cleanup.service';

@Module({
  imports: [],
  controllers: [SpaceController],
  providers: [SpaceService, SpaceMemberService, SpaceTrashCleanupService],
  exports: [SpaceService, SpaceMemberService],
})
export class SpaceModule {}
