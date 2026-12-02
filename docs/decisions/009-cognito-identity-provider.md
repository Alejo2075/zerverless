# ADR 009: Use Amazon Cognito as Identity Provider, with a Provider-Specific Federation Strategy per Sign-In Method

## Status

Superseded by [ADR 011](011-email-password-only-hosted-ui.md). Product decision: Google and GitHub sign-in are dropped for MVP, keeping only email/password. This record is kept for the reasoning behind the original three-method design and why it was reversed — the Cognito User Pool / no-Identity-Pool decision and the MFA policy below are still in effect.

## Context

Phase 3 (Onboard) requires email/password, GitHub, and Google sign-in for Zerverless's own product, backed by `services/identity`. `docs/architecture.md` already names Amazon Cognito as "the initial identity layer," but leaves the concrete integration undecided: User Pool vs. Identity Pool, hosted vs. custom UI, and — critically — how each of the three sign-in methods actually federates, since GitHub and Google are not interchangeable from Cognito's point of view.

This is a security-boundary decision (ADR 004's "IAM Non-Negotiables" spirit extends to how Zerverless authenticates its own users, not just customer AWS accounts), affects `services/identity` and every future consumer of user identity, and is expensive to reverse once real user accounts exist in a pool — it belongs in an ADR per `docs/development.md`.

## Decision

One Amazon Cognito **User Pool** per stage (`dev`, `prod`) is the identity layer for Zerverless's own platform. No Cognito **Identity Pool** is created in Phase 3: Identity Pools vend temporary AWS credentials directly to the browser, which nothing in Phase 3 needs — cross-account AWS access (Phase 4) is backend-initiated via STS, unrelated to Cognito Identity Pools.

Each sign-in method uses a different, deliberately chosen integration:

- **Email and password**: the frontend (`apps/site`) calls the User Pool's public app client directly (SRP-based `USER_SRP_AUTH`, `SignUp`, `ForgotPassword`). The password never transits `services/identity` or any Zerverless-operated server.
- **Google**: a native Cognito Identity Provider using real OIDC federation. Cognito's Hosted/Managed Login domain is configured but used only as an invisible redirect relay (`identity_provider=Google` on the authorize URL) — the user is redirected straight to Google's consent screen and back, never shown Cognito's own hosted form, keeping every visible screen on-brand.
- **GitHub**: **not** integrated through Cognito's native IdP mechanism. GitHub OAuth Apps issue OAuth 2.0 access tokens, not OIDC ID tokens, and GitHub supports neither OIDC discovery nor SAML for consumer sign-in — Cognito's built-in federation types (OIDC, SAML) don't apply. Instead: `apps/site` redirects to GitHub's own `/authorize` endpoint directly; a `services/identity` endpoint exchanges the returned code server-side (GitHub's OAuth client secret never reaches the browser), calls GitHub's `/user` and `/user/emails` APIs to resolve a verified identity, and mints real Cognito tokens for that user via Cognito's **custom authentication flow** (`DefineAuthChallenge` / `CreateAuthChallenge` / `VerifyAuthChallengeResponse` Lambda triggers), driven by the backend through `AdminInitiateAuth` / `AdminRespondToAuthChallenge`.

Considered and rejected for GitHub: standing up a small bespoke OIDC-bridge server (issuing its own ID tokens and exposing `/authorize`, `/token`, and a JWKS endpoint) purely so GitHub could be registered as a generic Cognito OIDC IdP. Rejected because it means operating and securing a second, home-grown pseudo-identity-provider for no functional benefit over the custom-auth-flow approach, which reuses Cognito's own token issuance.

MFA is configured `OPTIONAL` at the pool level, TOTP software token only — no SMS/Pinpoint origination is set up (avoids that cost and deliverability surface; TOTP is AWS's own recommended default). Per-permission MFA *enforcement* (required for users holding approval or deployment permissions, per `docs/architecture.md`) is out of scope until those permissions exist (Phase 7); the pool configuration chosen now does not block adding that later.

`PostConfirmation` triggers the creation of the corresponding `USER#<sub>` item in the shared DynamoDB table (owned by `services/identity`, per ADR 007) — this is the one synchronization point between Cognito's own user record and Zerverless's domain model.

## Consequences

### Positive

- No customer or Zerverless-user password is ever stored or seen by Zerverless's own backend for the password method.
- Every user-facing screen for every sign-in method stays on Zerverless's own brand (Inter, brand red, the site's component kit) — Cognito's generic Hosted UI is never rendered to a user.
- The GitHub integration reuses Cognito's own token issuance (via custom auth) instead of adding a second identity-provider surface to operate and secure.
- Leaves room to add Cognito Identity Pools later (Phase 4+) without restructuring the User Pool if a future need for browser-direct AWS credentials emerges.

### Negative

- GitHub sign-in requires bespoke `services/identity` code (the custom-auth Lambda triggers and the code-exchange endpoint) rather than a declarative Cognito IdP configuration — more code to maintain than Google's path.
- Custom auth flows are less standard than Cognito's built-in federation and require careful testing of the challenge/response state machine.
- TOTP-only MFA means users without an authenticator app have no MFA option until SMS (or another factor) is added later, if ever needed.

## Follow-up

Revisit if Cognito ever needs to vend AWS credentials directly to a browser client (would require adding an Identity Pool). Revisit MFA enforcement policy when approval/deployment permissions are introduced in Phase 7.
