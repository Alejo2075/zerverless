export interface Session {
  accessToken: string;
  idToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** No refresh-token exchange in this slice — expiry forces a re-login. */
  refreshToken: null;
}

export interface IdTokenClaims {
  email: string;
  sub: string;
}
