import { IsBoolean, IsOptional } from 'class-validator';
import { SpaceIdDto } from './space-id.dto';

export class DeleteSpaceDto extends SpaceIdDto {
  @IsOptional()
  @IsBoolean()
  permanentlyDelete?: boolean;
}
