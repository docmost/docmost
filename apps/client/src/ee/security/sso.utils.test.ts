import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SSO_PROVIDER } from "@/ee/security/contants.ts";
import { buildSsoLoginUrl } from "./sso.utils.ts";

function loginUrl(opts: Partial<Parameters<typeof buildSsoLoginUrl>[0]>) {
  return new URL(
    buildSsoLoginUrl({ providerId: "p1", type: SSO_PROVIDER.OIDC, ...opts }),
  );
}

describe("buildSsoLoginUrl", () => {
  beforeEach(() => void vi.stubEnv("APP_URL", "https://docs.example.com"));
  afterEach(() => void vi.unstubAllEnvs());

  it.each([
    [SSO_PROVIDER.OIDC, "/api/sso/oidc/p1/login"],
    [SSO_PROVIDER.GOOGLE, "/api/sso/google/login"],
  ])("carries the invitation token for %s", (type, pathname) => {
    const url = loginUrl({ type, invitationToken: "a+b&c" });
    expect(url.pathname).toBe(pathname);
    expect(url.searchParams.get("invitationToken")).toBe("a+b&c");
  });

  it("leaves the token out of an ordinary login", () => {
    expect(loginUrl({}).search).toBe("");
  });
});
