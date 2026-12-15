import { VerificationStatus } from '../../page/verification/page-verification-status.utils';
import { Space } from '@docmost/db/types/entity.types';

export class BreadcrumbItemDto {
  id: string;
  slugId: string;
  title: string;
  icon: string;
}

export class SearchResponseDto {
  id: string;
  title: string;
  icon: string;
  parentPageId: string;
  creatorId: string;
  rank: number;
  highlight: string;
  matchedText: string[];
  wholeWord: boolean;
  createdAt: Date;
  updatedAt: Date;
  space: Partial<Space>;
  verificationStatus?: VerificationStatus;
  breadcrumbs?: BreadcrumbItemDto[];
}
