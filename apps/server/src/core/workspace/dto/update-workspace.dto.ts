import { PartialType } from '@nestjs/mapped-types';
import { CreateWorkspaceDto } from './create-workspace.dto';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  isObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import {
  MIN_ANALYTICS_RETENTION_DAYS,
  PAGE_ANALYTICS_ACCESS_LEVELS,
  PageAnalyticsAccessLevel,
  SUPPORTED_LOCALES,
} from '../workspace.constants';
import { MCP_TOOL_NAMES } from '../mcp-tools.constants';
import { MAX_TRASH_RETENTION_DAYS } from '../../../common/helpers/constants';

export class UpdateWorkspaceDto extends PartialType(CreateWorkspaceDto) {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  emailDomains: string[];

  @IsOptional()
  @IsBoolean()
  enforceSso: boolean;

  @IsOptional()
  @IsBoolean()
  enforceMfa: boolean;

  @IsOptional()
  @IsBoolean()
  restrictApiToAdmins: boolean;

  @IsOptional()
  @IsBoolean()
  disableAnalytics: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(PAGE_ANALYTICS_ACCESS_LEVELS)
  pageAnalyticsAccess?: PageAnalyticsAccessLevel;

  @IsOptional()
  @IsInt()
  @Min(MIN_ANALYTICS_RETENTION_DAYS)
  @Max(Number.MAX_SAFE_INTEGER)
  analyticsRetentionDays?: number | null;

  @IsOptional()
  @IsBoolean()
  aiSearch: boolean;

  @IsOptional()
  @IsBoolean()
  generativeAi: boolean;

  @IsOptional()
  @IsBoolean()
  disablePublicSharing: boolean;

  @IsOptional()
  @IsBoolean()
  disableExport: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicSpaces: boolean;

  @IsOptional()
  @IsBoolean()
  publicSpacesDirectory: boolean;

  @IsOptional()
  @IsBoolean()
  mcpEnabled: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @ValidateBy({
    name: 'isMcpToolChanges',
    validator: {
      validate: (value) => {
        if (!isObject(value)) return false;
        const entries = Object.entries(value);
        return (
          entries.length > 0 &&
          entries.every(
            ([name, enabled]) =>
              MCP_TOOL_NAMES.includes(name) && typeof enabled === 'boolean',
          )
        );
      },
      defaultMessage: () => 'MCP tool changes must map known tools to booleans',
    },
  })
  mcpToolChanges?: Record<string, boolean>;

  @IsOptional()
  @IsBoolean()
  isScimEnabled: boolean;

  @IsOptional()
  @IsBoolean()
  aiChat: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_TRASH_RETENTION_DAYS, {
    message: 'Trash retention cannot exceed 100 years',
  })
  trashRetentionDays: number;

  @IsOptional()
  @IsBoolean()
  allowMemberTemplates: boolean;

  @IsOptional()
  @IsBoolean()
  htmlBlocks: boolean;

  @IsOptional()
  @IsBoolean()
  allowPersonalSpaces: boolean;

  @IsOptional()
  @IsString()
  @IsIn(['read', 'edit'])
  defaultPageEditMode: string;

  @IsOptional()
  @IsString()
  @IsIn(SUPPORTED_LOCALES)
  defaultLocale: string;

  @IsOptional()
  @IsBoolean()
  aiChatReadOnly: boolean;

  @IsOptional()
  @IsBoolean()
  aiChatWorkspaceKnowledgeOnly: boolean;

  @IsOptional()
  @IsBoolean()
  enforceMcpOauth: boolean;
}
