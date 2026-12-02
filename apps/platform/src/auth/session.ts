import type { IdTokenClaims, Session } from "./types";

const SESSION_STORAGE_KEY = "zerverless.auth.session";

/** sessionStorage, not pure in-memory — survives a page refresh mid-flow,
 * still clears on tab close. No worse a security profile than in-memory for
 * a public OAuth client with short-lived tokens (see docs/plans, decision
 * made while planning this app). */
export function setSession(session: Session): void {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

function readSession(): Session | null {
  const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

function isExpired(session: Session): boolean {
  return Date.now() >= session.expiresAt;
}

export function isAuthenticated(): boolean {
  const session = readSession();
  return session !== null && !isExpired(session);
}

/** The exact shape packages/sdk's IdentityClientOptions.getAccessToken
 * expects — async even though today's implementation is synchronous, so a
 * later refresh-token exchange can be added without changing the call
 * signature on either end. No refresh in this slice: an expired token
 * resolves to null, forcing a re-login via the Hosted UI rather than a
 * silent refresh. */
export function getAccessToken(): Promise<string | null> {
  const session = readSession();
  if (!session || isExpired(session)) return Promise.resolve(null);
  return Promise.resolve(session.accessToken);
}

export function getIdToken(): string | null {
  const session = readSession();
  if (!session || isExpired(session)) return null;
  return session.idToken;
}

/** Decodes the ID token's payload — no signature verification needed
 * client-side, since the token only ever arrives via the direct HTTPS
 * exchange with Cognito's token endpoint (exchangeCodeForTokens), never
 * from an untrusted source. */
export function getIdTokenClaims(): IdTokenClaims | null {
  const idToken = getIdToken();
  if (!idToken) return null;

  const payload = idToken.split(".")[1];
  if (!payload) return null;

  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64)) as IdTokenClaims;
  } catch {
    return null;
  }
}
