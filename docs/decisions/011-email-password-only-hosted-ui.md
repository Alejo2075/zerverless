# ADR 011: Email/Password Only via Cognito Hosted UI, Dropping Google and GitHub Sign-In

## Status

Accepted

## Context

ADR 009 committed to three sign-in methods (email/password, Google, GitHub) with a different federation mechanism for each — custom SRP forms for password, native OIDC federation for Google, and a bespoke Cognito custom-auth bridge for GitHub (`DefineAuthChallenge`/`CreateAuthChallenge`/`VerifyAuthChallengeResponse` plus a `services/identity` code-exchange endpoint). That design also left the cross-app session handoff between `apps/site` (where sign-in happened) and `apps/platform` (where the session was needed) as an explicitly unresolved open question — see `docs/plans/phase-3-onboard.md`.

Product decision: for MVP, only email/password sign-in is needed. Google and GitHub are dropped, not deferred behind a flag — the User Pool, its client, and `services/identity` no longer carry any code or infrastructure for them. This removes the two most bespoke, hardest-to-verify pieces of ADR 009 (the GitHub custom-auth state machine, the Google IdP wiring) before they had any real users depending on them.

## Decision

The Cognito User Pool (one per stage, no Identity Pool) and its MFA policy are unchanged from ADR 009. What changes is how sign-in happens:

- **Sign-in method**: email/password only. No Google, no GitHub. `services/identity` no longer has any GitHub-exchange endpoint, custom-auth Lambda triggers, or Google Identity Provider — all removed, not just unused.
- **UI**: Cognito's own Hosted/Managed Login UI, at a real per-stage domain (`auth.zerverless.com` in prod via the existing `DnsStack`/`IdentityStack` custom-domain wiring; the auto-generated Cognito prefix domain in dev). This reverses ADR 009's "never shown to the user" position for the Hosted UI — it's now the actual login screen, not an invisible relay. `apps/site`/`apps/platform` no longer build or call any custom sign-in form; they redirect to the Hosted UI's `/login` endpoint and receive an authorization code back.
- **Callback target**: the OAuth Authorization Code flow's callback lands directly on `apps/platform` (`app.zerverless.com`, `http://localhost:5173/auth/callback` in dev) — not `apps/site`. This eliminates the cross-app session-handoff problem entirely: the app that needs the session is the one that receives the code and exchanges it, with nothing to hand off.
- **User Pool Client**: `supportedIdentityProviders` is `[COGNITO]` only. `authFlows` drops `custom` (no more `CUSTOM_AUTH`, since nothing uses it) but keeps `userSrp` (Cognito's Hosted UI login form uses SRP internally). `oAuth.flows.authorizationCodeGrant` stays — the Hosted UI redirect flow needs it regardless of which identity providers are configured.
- **PostConfirmation** stays: it's what creates the domain `USER#<sub>` DynamoDB record after a user confirms their email, independent of which sign-in method they used.

## Consequences

### Positive

- Removes ~5 Lambda functions (`PreSignUp`, `DefineAuthChallenge`, `CreateAuthChallenge`, `VerifyAuthChallengeResponse`, `GithubExchangeFunction`), 2 Secrets Manager secrets, 1 Cognito Identity Provider, and the GitHub OAuth App registration requirement — significantly less surface area to build, test, and operate before MVP validates the core loop.
- The cross-app session-handoff question ADR 009/the Phase 3 plan left open is gone — there's only one app that ever handles a session.
- Standard OAuth Authorization Code flow via a well-tested, AWS-operated login page instead of a bespoke custom-auth state machine.

### Negative

- Cognito's Hosted UI is shown to the user — no longer perfectly on-brand out of the box (ADR 009's explicit goal). Cognito supports basic Hosted UI customization (logo, CSS) if this matters later, but that's not built now.
- Google and GitHub sign-in aren't just deferred — re-adding either later means redoing real work (a new Identity Provider and/or the custom-auth bridge), not flipping a flag.

## Follow-up

If Google or GitHub sign-in is wanted later, ADR 009's federation approach for each is still a valid reference for how to build it — nothing about this decision forecloses adding them back; the User Pool Client's `supportedIdentityProviders` list is exactly where that would reattach.
