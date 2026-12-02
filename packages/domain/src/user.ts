export interface User {
  /** Cognito `sub` — the stable, immutable identifier for this user. */
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}
