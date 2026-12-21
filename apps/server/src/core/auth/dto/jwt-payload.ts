export enum JwtType {
  ACCESS = 'access',
  COLLAB = 'collab',
  EXCHANGE = 'exchange',
  ATTACHMENT = 'attachment',
  ATTACHMENT_UPLOAD = 'attachment_upload',
  MFA_TOKEN = 'mfa_token',
  API_KEY = 'api_key',
  PDF_RENDER = 'pdf_render',
  PDF_EXPORT_DOWNLOAD = 'pdf_export_download',
  OAUTH_ACCESS = 'oauth_access',
}
export type JwtPayload = {
  sub: string;
  email: string;
  workspaceId: string;
  type: 'access';
  sessionId?: string;
};

export type JwtCollabPayload = {
  sub: string;
  workspaceId: string;
  type: 'collab';
  sessionId?: string;
};

export type JwtExchangePayload = {
  sub: string;
  workspaceId: string;
  type: 'exchange';
};

export type SharedAttachmentSource =
  | { type: 'page-share'; shareId: string }
  | { type: 'public-space'; spaceId: string };

export type JwtAttachmentPayload = {
  attachmentId: string;
  pageId: string;
  workspaceId: string;
  type: 'attachment';
  source: SharedAttachmentSource | { type: 'mcp' } | { type: 'pdf-render' };
};

export type JwtAttachmentUploadPayload = {
  sub: string;
  workspaceId: string;
  pageId: string;
  jti: string;
  type: 'attachment_upload';
};

export interface JwtMfaTokenPayload {
  sub: string;
  workspaceId: string;
  type: 'mfa_token';
  ldapProviderId?: string;
}

export type JwtApiKeyPayload = {
  sub: string;
  workspaceId: string;
  apiKeyId: string;
  type: 'api_key';
};

export type JwtPdfRenderPayload = {
  sub: string;
  pageId: string;
  workspaceId: string;
  type: 'pdf_render';
};

export type JwtPdfExportDownloadPayload = {
  sub?: string;
  fileTaskId: string;
  workspaceId: string;
  type: 'pdf_export_download';
};

export type JwtOAuthPayload = {
  sub: string;
  workspaceId: string;
  grantId: string;
  scope: string;
  aud: string;
  iss: string;
  jti: string;
  type: JwtType.OAUTH_ACCESS;
};
