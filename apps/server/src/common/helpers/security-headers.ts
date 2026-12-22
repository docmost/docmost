export type SecurityHeader = { name: string; value: string };

export function resolveFrameHeader(
  iframeEmbedAllowed: boolean,
  allowedOrigins: string[],
): SecurityHeader | null {
  if (!iframeEmbedAllowed) {
    return { name: 'X-Frame-Options', value: 'SAMEORIGIN' };
  }

  if (allowedOrigins.length === 0) {
    return null;
  }

  return {
    name: 'Content-Security-Policy',
    value: `frame-ancestors 'self' ${allowedOrigins.join(' ')}`,
  };
}

// Deny OAuth consent in iframe
export const OAUTH_CONSENT_PATH = '/oauth/consent';

// Limit the PDF render page to same-origin resources
export const PDF_RENDER_PATH = '/pdf-render';

const PDF_RENDER_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export function resolveSecurityHeadersForPath(
  path: string,
  configuredHeader: SecurityHeader | null,
): SecurityHeader[] {
  if (path === OAUTH_CONSENT_PATH || path.startsWith(`${OAUTH_CONSENT_PATH}/`)) {
    return [
      { name: 'X-Frame-Options', value: 'DENY' },
      { name: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ];
  }
  if (path === PDF_RENDER_PATH || path.startsWith(`${PDF_RENDER_PATH}/`)) {
    return [
      { name: 'X-Frame-Options', value: 'DENY' },
      { name: 'Content-Security-Policy', value: PDF_RENDER_POLICY },
    ];
  }
  return configuredHeader ? [configuredHeader] : [];
}
