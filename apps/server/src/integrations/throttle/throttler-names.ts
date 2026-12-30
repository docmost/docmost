export const AUTH_THROTTLER = 'auth';
export const AI_CHAT_THROTTLER = 'ai-chat';
export const OAUTH_REGISTER_THROTTLER = 'oauth-register';
export const OAUTH_TOKEN_THROTTLER = 'oauth-token';
export const OAUTH_AUTHORIZE_THROTTLER = 'oauth-authorize';
export const SIEM_TEST_THROTTLER = 'siem-test';
export const UNFURL_THROTTLER = 'integration-unfurl';
export const CLOUD_EMAIL_THROTTLER = 'cloud-email';
export const BASE_FORM_SUBMIT_THROTTLER = 'base-form-submit';
export const BASE_FORM_INFO_THROTTLER = 'base-form-info';
export const MICROSOFT_GRAPH_THROTTLER = 'microsoft-graph';
export const CLOUD_STORAGE_THROTTLER = 'cloud-storage';
export const UNSPLASH_THROTTLER = 'unsplash';
export const TEMPLATE_USE_THROTTLER = 'template-use';
export const LINK_PREVIEW_THROTTLER = 'link-preview';
export const INVITE_CREATE_THROTTLER = 'invite-create';
export const INVITE_RESEND_THROTTLER = 'invite-resend';
export const SEARCH_THROTTLER = 'search';

// Every named throttler must appear here; spread it in @SkipThrottle and re-enable per name with false.
export const ALL_NAMED_THROTTLERS_SKIPPED: Record<string, boolean> = {
  [AUTH_THROTTLER]: true,
  [AI_CHAT_THROTTLER]: true,
  [OAUTH_REGISTER_THROTTLER]: true,
  [OAUTH_TOKEN_THROTTLER]: true,
  [OAUTH_AUTHORIZE_THROTTLER]: true,
  [SIEM_TEST_THROTTLER]: true,
  [UNFURL_THROTTLER]: true,
  [CLOUD_EMAIL_THROTTLER]: true,
  [BASE_FORM_SUBMIT_THROTTLER]: true,
  [BASE_FORM_INFO_THROTTLER]: true,
  [MICROSOFT_GRAPH_THROTTLER]: true,
  [CLOUD_STORAGE_THROTTLER]: true,
  [UNSPLASH_THROTTLER]: true,
  [TEMPLATE_USE_THROTTLER]: true,
  [LINK_PREVIEW_THROTTLER]: true,
  [INVITE_CREATE_THROTTLER]: true,
  [INVITE_RESEND_THROTTLER]: true,
  [SEARCH_THROTTLER]: true,
};
