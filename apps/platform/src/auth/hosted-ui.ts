import { env } from "../lib/env";

import { generateCodeChallenge, generateCodeVerifier, generateRandomString } from "./pkce";
import type { Session } from "./types";

const PKCE_STORAGE_KEY = "zerverless.auth.pkce";

export interface StashedPkce {
  verifier: string;
  state: string;
  /** Where to send the user after a successful sign-in, instead of "/" — e.g. an invitation-accept link that only works once they're signed in. */
  returnTo?: string;
}

/** Must always match window.location.origin exactly, or Cognito rejects the
 * redirect — computed, not configured (infrastructure/config/stage.ts's dev
 * authCallbackUrls is hardcoded to http://localhost:5173/auth/callback). */
function callbackUrl(): string {
  return `${window.location.origin}/auth/callback`;
}

export function buildAuthorizeUrl(params: { codeChallenge: string; state: string }): string {
  const url = new URL("/oauth2/authorize", env.cognitoHostedUiDomain);
  url.searchParams.set("client_id", env.userPoolClientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("redirect_uri", callbackUrl());
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export function buildLogoutUrl(): string {
  const url = new URL("/logout", env.cognitoHostedUiDomain);
  url.searchParams.set("client_id", env.userPoolClientId);
  url.searchParams.set("logout_uri", window.location.origin);
  return url.toString();
}

/** The token endpoint (POST .../oauth2/token) needs the same redirect_uri
 * value that was sent to /oauth2/authorize — exported so callback.tsx's
 * code exchange can reuse it without re-deriving it. */
export function getCallbackUrl(): string {
  return callbackUrl();
}

/** Generates a PKCE verifier + CSRF state, stashes both in sessionStorage
 * (survives the full-page redirect to Cognito and back), then navigates to
 * the Hosted UI's sign-in page. `returnTo`, when given, is where
 * /auth/callback sends the user after success instead of "/" — Cognito's
 * own `state`/redirect flow has no return-path mechanism of its own, so
 * this rides along in the same stashed sessionStorage entry. */
export async function redirectToSignIn(returnTo?: string): Promise<void> {
  const verifier = generateCodeVerifier();
  const state = generateRandomString();
  const codeChallenge = await generateCodeChallenge(verifier);

  const stashed: StashedPkce = { verifier, state, returnTo };
  sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify(stashed));

  window.location.assign(buildAuthorizeUrl({ codeChallenge, state }));
}

/** Reads and clears the PKCE verifier/state stashed by redirectToSignIn —
 * one-shot, called from the /auth/callback route. */
export function consumeStashedPkce(): StashedPkce | null {
  const raw = sessionStorage.getItem(PKCE_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StashedPkce;
  } catch {
    return null;
  }
}

export function redirectToSignOut(): void {
  window.location.assign(buildLogoutUrl());
}

interface CognitoTokenResponse {
  access_token: string;
  id_token: string;
  expires_in: number;
  token_type: string;
  refresh_token?: string;
}

/** POSTs to Cognito's token endpoint (Authorization Code + PKCE — the User
 * Pool Client is public, generateSecret: false, so no client secret is
 * sent). redirect_uri must match what /oauth2/authorize was called with. */
export async function exchangeCodeForTokens(code: string, verifier: string): Promise<Session> {
  const url = new URL("/oauth2/token", env.cognitoHostedUiDomain);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: env.userPoolClientId,
    code,
    redirect_uri: callbackUrl(),
    code_verifier: verifier,
  });

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    throw new Error(`Cognito token exchange failed (${String(response.status)}).`);
  }

  const data = (await response.json()) as CognitoTokenResponse;
  return {
    accessToken: data.access_token,
    idToken: data.id_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    refreshToken: null,
  };
}
