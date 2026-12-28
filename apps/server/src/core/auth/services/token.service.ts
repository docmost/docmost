import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import { EnvironmentService } from '../../../integrations/environment/environment.service';
import {
  JwtApiKeyPayload,
  JwtAttachmentPayload,
  JwtAttachmentUploadPayload,
  JwtCollabPayload,
  JwtExchangePayload,
  JwtMfaTokenPayload,
  JwtPayload,
  JwtPdfExportDownloadPayload,
  JwtPdfRenderPayload,
  JwtType,
} from '../dto/jwt-payload';
import { User } from '@docmost/db/types/entity.types';
import { isUserDisabled } from '../../../common/helpers';
import { v7 as uuid7 } from 'uuid';
import { ATTACHMENT_UPLOAD_TOKEN_TTL_SECONDS } from '../auth.constants';

@Injectable()
export class TokenService {
  constructor(
    private jwtService: JwtService,
    private environmentService: EnvironmentService,
  ) {}

  async generateAccessToken(user: User, sessionId: string): Promise<string> {
    if (isUserDisabled(user)) {
      throw new ForbiddenException();
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      workspaceId: user.workspaceId,
      type: JwtType.ACCESS,
      sessionId,
    };
    return this.jwtService.sign(payload);
  }

  async generateCollabToken(
    user: User,
    workspaceId: string,
    sessionId?: string,
  ): Promise<string> {
    if (isUserDisabled(user)) {
      throw new ForbiddenException();
    }

    const payload: JwtCollabPayload = {
      sub: user.id,
      workspaceId,
      type: JwtType.COLLAB,
      sessionId,
    };
    const expiresIn = '24h';
    return this.jwtService.sign(payload, { expiresIn });
  }

  async generateExchangeToken(
    userId: string,
    workspaceId: string,
  ): Promise<string> {
    const payload: JwtExchangePayload = {
      sub: userId,
      workspaceId: workspaceId,
      type: JwtType.EXCHANGE,
    };
    return this.jwtService.sign(payload, { expiresIn: '10s' });
  }

  async generateAttachmentToken(
    opts: Omit<JwtAttachmentPayload, 'type'>,
  ): Promise<string> {
    const payload: JwtAttachmentPayload = {
      attachmentId: opts.attachmentId,
      pageId: opts.pageId,
      workspaceId: opts.workspaceId,
      source: opts.source,
      type: JwtType.ATTACHMENT,
    };
    // Links are intentionally valid for one hour, like presigned URLs.
    return this.jwtService.sign(payload, { expiresIn: '1h' });
  }

  async generateAttachmentUploadToken(opts: {
    userId: string;
    workspaceId: string;
    pageId: string;
  }): Promise<string> {
    const payload: JwtAttachmentUploadPayload = {
      sub: opts.userId,
      workspaceId: opts.workspaceId,
      pageId: opts.pageId,
      jti: uuid7(),
      type: JwtType.ATTACHMENT_UPLOAD,
    };
    return this.jwtService.sign(payload, {
      expiresIn: ATTACHMENT_UPLOAD_TOKEN_TTL_SECONDS,
    });
  }

  async generateMfaToken(
    user: User,
    workspaceId: string,
    ldapProviderId?: string,
  ): Promise<string> {
    if (isUserDisabled(user)) {
      throw new ForbiddenException();
    }

    const payload: JwtMfaTokenPayload = {
      sub: user.id,
      workspaceId,
      type: JwtType.MFA_TOKEN,
      ldapProviderId,
    };
    return this.jwtService.sign(payload, { expiresIn: '5m' });
  }

  async generateApiToken(opts: {
    apiKeyId: string;
    user: User;
    workspaceId: string;
    expiresIn: StringValue | number;
  }): Promise<string> {
    const { apiKeyId, user, workspaceId, expiresIn } = opts;
    if (isUserDisabled(user)) {
      throw new ForbiddenException();
    }

    const payload: JwtApiKeyPayload = {
      sub: user.id,
      apiKeyId: apiKeyId,
      workspaceId,
      type: JwtType.API_KEY,
    };

    return this.jwtService.sign(payload, { expiresIn });
  }

  async generatePdfRenderToken(
    pageId: string,
    workspaceId: string,
    userId: string,
  ): Promise<string> {
    const payload: JwtPdfRenderPayload = {
      sub: userId,
      pageId,
      workspaceId,
      type: JwtType.PDF_RENDER,
    };
    return this.jwtService.sign(payload, { expiresIn: '60s' });
  }

  async generatePdfExportDownloadToken(
    fileTaskId: string,
    workspaceId: string,
    userId: string,
  ): Promise<string> {
    const payload: JwtPdfExportDownloadPayload = {
      sub: userId,
      fileTaskId,
      workspaceId,
      type: JwtType.PDF_EXPORT_DOWNLOAD,
    };
    return this.jwtService.sign(payload, { expiresIn: '1h' });
  }

  async verifyJwt(token: string, tokenType: string) {
    const payload = await this.jwtService.verifyAsync(token, {
      secret: this.environmentService.getAppSecret(),
    });

    if (payload.type !== tokenType) {
      throw new UnauthorizedException(
        'Invalid JWT token. Token type does not match.',
      );
    }

    return payload;
  }
}
