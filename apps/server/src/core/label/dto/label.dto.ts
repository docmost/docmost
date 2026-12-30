import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { LabelType } from '@docmost/db/repos/label/label.repo';
import { PageIdDto } from '../../page/dto/page.dto';
import { normalizeLabelName } from '../utils';
import {
  INVALID_LABEL_NAME,
  LABEL_NAME_MAX_LENGTH,
  LABEL_NAME_PATTERN,
  MAX_LABELS_PER_REQUEST,
} from '../label.constants';

//TODO: We may support SPACE/TEMPLATE labels in the future
const SUPPORTED_LABEL_TYPES: LabelType[] = [LabelType.PAGE];

export class AddLabelsDto extends PageIdDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LABELS_PER_REQUEST)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @Transform(({ value }) =>
    Array.isArray(value) ? value.map(normalizeLabelName) : value,
  )
  @MaxLength(LABEL_NAME_MAX_LENGTH, { each: true })
  @Matches(LABEL_NAME_PATTERN, { each: true, message: INVALID_LABEL_NAME })
  names: string[];
}

export class RemoveLabelDto extends PageIdDto {
  @IsUUID()
  labelId: string;
}

export class FindPagesByLabelDto {
  @IsOptional()
  @IsUUID()
  labelId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizeLabelName(value) : value,
  )
  @MaxLength(LABEL_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsUUID()
  spaceId?: string;
}

export class LabelInfoDto {
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizeLabelName(value) : value,
  )
  @MaxLength(LABEL_NAME_MAX_LENGTH)
  name: string;

  @IsString()
  @IsIn(SUPPORTED_LABEL_TYPES)
  type: LabelType;

  @IsOptional()
  @IsUUID()
  spaceId?: string;
}

export class ListLabelsDto {
  @IsString()
  @IsIn(SUPPORTED_LABEL_TYPES)
  type: LabelType;
}
