import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildAuthorizeUrl,
  buildLogoutUrl,
  consumeStashedPkce,
  redirectToSignIn,
  redirectToSignOut,
} from "./hosted-ui";

/** jsdom's window.location.assign isn't configurable, so vi.spyOn can't
 * redefine it directly — replace the whole location object for the test. */
function mockLocationAssign(): ReturnType<typeof vi.fn> {
  const assignMock = vi.fn();
  const originalLocation = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: assignMock },
  });
  return assignMock;
}

const originalLocation = window.location;
afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

describe("buildAuthorizeUrl", () => {
  it("builds the Cognito Hosted UI authorize URL with PKCE params", () => {
    const url = new URL(
      buildAuthorizeUrl({ codeChallenge: "test-challenge", state: "test-state" }),
    );

    expect(url.origin).toBe("https://test-domain.auth.us-east-1.amazoncognito.com");
    expect(url.pathname).toBe("/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe("test-client-id");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:5173/auth/callback");
    expect(url.searchParams.get("code_challenge")).toBe("test-challenge");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe("test-state");
  });
});

describe("buildLogoutUrl", () => {
  it("builds the Cognito Hosted UI logout URL", () => {
    const url = new URL(buildLogoutUrl());

    expect(url.pathname).toBe("/logout");
    expect(url.searchParams.get("client_id")).toBe("test-client-id");
    expect(url.searchParams.get("logout_uri")).toBe("http://localhost:5173");
  });
});

describe("redirectToSignIn", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("stashes the PKCE verifier and state in sessionStorage before navigating", async () => {
    const assignMock = mockLocationAssign();

    await redirectToSignIn();

    const stashed = consumeStashedPkce();
    expect(stashed?.verifier).toMatch(/^[A-Za-z0-9\-_]{43}$/);
    expect(stashed?.state).toMatch(/^[A-Za-z0-9\-_]{43}$/);
    expect(assignMock).toHaveBeenCalledTimes(1);
    expect(assignMock.mock.calls[0]?.[0]).toContain(stashed?.state);
  });

  it("stashes an optional returnTo path alongside the PKCE verifier", async () => {
    mockLocationAssign();

    await redirectToSignIn("/invitations/accept?workspaceId=ws_1&invitationId=inv_1");

    const stashed = consumeStashedPkce();
    expect(stashed?.returnTo).toBe("/invitations/accept?workspaceId=ws_1&invitationId=inv_1");
  });
});

describe("consumeStashedPkce", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("returns null and stays null on repeated reads when nothing was stashed", () => {
    expect(consumeStashedPkce()).toBeNull();
    expect(consumeStashedPkce()).toBeNull();
  });

  it("is one-shot — a second read after a stash returns null", () => {
    sessionStorage.setItem("zerverless.auth.pkce", JSON.stringify({ verifier: "v", state: "s" }));

    expect(consumeStashedPkce()).toEqual({ verifier: "v", state: "s" });
    expect(consumeStashedPkce()).toBeNull();
  });
});

describe("redirectToSignOut", () => {
  it("navigates to the Hosted UI logout URL", () => {
    const assignMock = mockLocationAssign();

    redirectToSignOut();

    expect(assignMock).toHaveBeenCalledWith(expect.stringContaining("/logout"));
  });
});
