import { beforeEach, describe, expect, it } from "vitest";

import {
  clearSession,
  getAccessToken,
  getIdToken,
  getIdTokenClaims,
  isAuthenticated,
  setSession,
} from "./session";
import type { Session } from "./types";

function base64UrlJson(value: unknown): string {
  const json = JSON.stringify(value);
  const base64 = btoa(json);
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeIdToken(claims: { email: string; sub: string }): string {
  return `${base64UrlJson({ alg: "RS256" })}.${base64UrlJson(claims)}.signature`;
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    accessToken: "access-token",
    idToken: "id-token",
    expiresAt: Date.now() + 60_000,
    refreshToken: null,
    ...overrides,
  };
}

describe("session", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("is unauthenticated with no session stored", async () => {
    expect(isAuthenticated()).toBe(false);
    await expect(getAccessToken()).resolves.toBeNull();
    expect(getIdToken()).toBeNull();
  });

  it("is authenticated after setSession, with the stored tokens readable", async () => {
    setSession(makeSession());

    expect(isAuthenticated()).toBe(true);
    await expect(getAccessToken()).resolves.toBe("access-token");
    expect(getIdToken()).toBe("id-token");
  });

  it("clearSession removes the stored session", async () => {
    setSession(makeSession());
    clearSession();

    expect(isAuthenticated()).toBe(false);
    await expect(getAccessToken()).resolves.toBeNull();
  });

  it("treats an expired session as unauthenticated rather than returning a stale token", async () => {
    setSession(makeSession({ expiresAt: Date.now() - 1000 }));

    expect(isAuthenticated()).toBe(false);
    await expect(getAccessToken()).resolves.toBeNull();
    expect(getIdToken()).toBeNull();
  });

  it("decodes the email/sub claims from a stored ID token", () => {
    const idToken = makeIdToken({ email: "person@example.com", sub: "user-123" });
    setSession(makeSession({ idToken }));

    expect(getIdTokenClaims()).toEqual({ email: "person@example.com", sub: "user-123" });
  });

  it("returns null claims with no session, and doesn't throw on a malformed token", () => {
    expect(getIdTokenClaims()).toBeNull();

    setSession(makeSession({ idToken: "not-a-jwt" }));
    expect(getIdTokenClaims()).toBeNull();
  });
});
