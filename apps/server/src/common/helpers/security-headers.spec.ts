import {
  resolveFrameHeader,
  resolveSecurityHeadersForPath,
  SecurityHeader,
} from './security-headers';

describe('resolveFrameHeader', () => {
  it('denies framing with X-Frame-Options when embedding is off', () => {
    expect(resolveFrameHeader(false, [])).toEqual({
      name: 'X-Frame-Options',
      value: 'SAMEORIGIN',
    });
  });

  it('returns null when embedding is on but no origins are configured', () => {
    expect(resolveFrameHeader(true, [])).toBeNull();
  });

  it('emits a frame-ancestors CSP for the allowed origins', () => {
    expect(resolveFrameHeader(true, ['https://a.example', 'https://b.example']))
      .toEqual({
        name: 'Content-Security-Policy',
        value: "frame-ancestors 'self' https://a.example https://b.example",
      });
  });
});

describe('resolveSecurityHeadersForPath', () => {
  const configured: SecurityHeader = {
    name: 'Content-Security-Policy',
    value: "frame-ancestors 'self' https://a.example",
  };

  it.each(['/oauth/consent', '/oauth/consent/nested'])(
    'force-denies %s regardless of configured header',
    (path) => {
      expect(resolveSecurityHeadersForPath(path, configured)).toEqual([
        { name: 'X-Frame-Options', value: 'DENY' },
        { name: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
      ]);
    },
  );

  it('force-denies consent even when the global header is absent', () => {
    expect(resolveSecurityHeadersForPath('/oauth/consent', null)).toEqual([
      { name: 'X-Frame-Options', value: 'DENY' },
      { name: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ]);
  });

  it('does not match an unrelated path that merely contains the prefix', () => {
    expect(
      resolveSecurityHeadersForPath('/oauth/consenting-adults', configured),
    ).toEqual([configured]);
  });

  it('passes the configured header through for other paths', () => {
    expect(resolveSecurityHeadersForPath('/home', configured)).toEqual([
      configured,
    ]);
  });

  it('returns nothing for other paths when no header is configured', () => {
    expect(resolveSecurityHeadersForPath('/home', null)).toEqual([]);
  });

  const RENDER_POLICY =
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'none'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

  it.each(['/pdf-render', '/pdf-render/0199a8f2-7b1c-7000-8000-000000000001'])(
    'limits %s to same-origin resources regardless of configured header',
    (path) => {
      expect(resolveSecurityHeadersForPath(path, configured)).toEqual([
        { name: 'X-Frame-Options', value: 'DENY' },
        { name: 'Content-Security-Policy', value: RENDER_POLICY },
      ]);
    },
  );

  it('limits the render page even when the global header is absent', () => {
    expect(resolveSecurityHeadersForPath('/pdf-render/abc', null)).toEqual([
      { name: 'X-Frame-Options', value: 'DENY' },
      { name: 'Content-Security-Policy', value: RENDER_POLICY },
    ]);
  });

  it('does not match a path that merely starts with the render prefix', () => {
    expect(resolveSecurityHeadersForPath('/pdf-renderer', configured)).toEqual([
      configured,
    ]);
  });
});
