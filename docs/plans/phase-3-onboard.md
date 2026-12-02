# Phase 3 — Onboard: Implementation Plan

## Status

**Track B (Backend & Infrastructure): complete and deployed to `dev`.** ADRs 009/010/011, all seven shared packages (`domain`, `contracts`, `validation`, `config`, `observability`, `aws`, `testing`), `packages/auth`, seven infrastructure stacks (`FoundationStack`, `DataStack`, `DnsStack` — prod only, `IdentityStack`, `ApiStack`, `EventsStack`, `IdentityServiceStack`), `services/identity`, and `packages/brand`/`packages/sdk` are all built, tested, synth-verified for both `dev` and `prod`, and deployed to the `dev` AWS account. `prod` is built and synth-verified but intentionally not deployed yet — waiting on Track A being ready (see the wrap-up report for exact remaining prod steps: OAuth secret population no longer applies after ADR 011, but the deploy/verify sequence still does).

**Track A: `apps/platform`'s Phase 3 slice is now built** (`feature/platform-app`) — see its section below for exactly what shipped and what's still open (hosting infra, a real deploy, end-to-end verification). `apps/site` and `apps/cli` are not built here; `apps/site` is in progress on a separate branch. This document is both the plan Track B was built from and, in its amendments below, the as-built reference for Track A.

Corrections vs. the original plan, made during implementation:
- **Cognito Lambda triggers live in `identity-stack.ts`, not a separate service stack.** `UserPool.addTrigger()` mutates the User Pool's own CloudFormation resource to reference the trigger Lambda's ARN; combined with those Lambdas needing the pool's id back, splitting them into `identity-service-stack.ts` produced a genuine CDK cyclic-stack-dependency error at synth time. `identity-service-stack.ts` still owns everything HTTP-API-facing (workspace/project routes) and only ever reads from `identity-stack`/`data-stack`/`api-stack`/`events-stack`'s outputs, so no cycle exists there.
- **`packages/sdk` does not include an `auth/session` cross-app token-handoff helper.** `createIdentityClient` accepts a `getAccessToken` callback instead, mechanism-agnostic on purpose.
- **ADR 011 (later) dropped Google and GitHub sign-in, keeping only email/password, via Cognito's own Hosted UI rather than a custom-built form.** This also eliminated the cross-app session-handoff question above — the OAuth callback lands directly on `apps/platform`, so there's only one app that ever holds a session. See the "Auth simplification (ADR 011)" section below; everything elsewhere in this document describing Google/GitHub/`apps/site` auth screens is the original as-built Track B state, superseded by that section.

## Auth simplification (ADR 011)

After the Track B state described below was built and deployed to `dev`, the sign-in method list was cut down to **email/password only** — Google and GitHub sign-in are dropped, not deferred. Full reasoning in `docs/decisions/011-email-password-only-hosted-ui.md`; summary of what changed:

- **Removed entirely**: `GoogleIdentityProvider`, `GoogleOAuthSecret`, `GitHubOAuthSecret`, the `PreSignUp`/`DefineAuthChallenge`/`CreateAuthChallenge`/`VerifyAuthChallengeResponse` Lambda triggers, the `github-exchange` handler and its `POST /auth/github/exchange` route, `services/identity/src/auth/github-client.ts`. `PostConfirmation` stays (still creates the domain `USER#<sub>` record).
- **Sign-in UI**: Cognito's own Hosted UI, not a custom form — this reverses ADR 009's "never shown to the user" position. `apps/site` no longer needs sign-up/sign-in/forgot-password screens at all; it only needs a link/button to the Hosted UI's `/login` endpoint.
- **OAuth callback lands on `apps/platform` directly** (`app.zerverless.com`, `http://localhost:5173/auth/callback` in dev — note the port: Vite's default, not the `3000` originally assumed for a Next.js `apps/site` callback), not `apps/site`. This is what eliminates the cross-app session-handoff question entirely — `apps/platform` receives the code and exchanges it itself.
- `UserPoolClient.supportedIdentityProviders` is `[COGNITO]` only; `authFlows` drops `custom`, keeps `userSrp` (Hosted UI's login form still uses SRP internally).
- `authCallbackUrls`/`authLogoutUrls` in `infrastructure/config/stage.ts` updated accordingly.

Everything below this section describing Google/GitHub, `github-exchange`, or auth screens in `apps/site` reflects the original Track B build *before* this change — kept for history per the ADR trail, not current.

## Context

`docs/roadmap.md` marks Phase 2 (Foundation) done and Phase 3 (Onboard) as next: marketing site, docs, authentication (email/password + GitHub + Google sign-in), registration, workspace creation, basic workspace roles, project creation, and an initial onboarding flow. Done means: a visitor understands the product, a user can register/sign in, create a workspace, create a project, and gets guided toward connecting AWS or creating an application (Phase 4/6, not built yet).

Verified against the actual repo (not just docs, which are slightly stale on this point): Foundation *is* real — `infrastructure/` already has a working CDK app (`FoundationStack`, one SSM parameter, per-stage config) plus a functioning pnpm+Turborepo root (lint/typecheck/test/build/infra:* scripts, CI running lint→typecheck→test→build, no AWS access). But `apps/`, `services/`, and `packages/` genuinely didn't exist yet before this work — Phase 3 is the first phase to create any application code, and the first to add real resources (Cognito, the shared DynamoDB table, EventBridge, API Gateway) to infrastructure.

**The user is building everything user-facing (Track A) themselves.** This plan is split in two so that split is explicit: **Track A** is the web/CLI/platform surface (`apps/site`, `apps/platform`, `apps/cli`) the user owns. **Track B** is everything else required for Track A to actually work: infrastructure (Cognito, DynamoDB, API Gateway, EventBridge), the `services/identity` backend, and the shared packages that give Track A its data contracts and design tokens. The seam between the two tracks is a fixed, versioned interface: `packages/contracts` (request/response/event shapes) and `packages/sdk` (the typed client Track A calls).

Two things were underspecified in the docs and are now decided (both affect Track B, but Track A should know the outcome):
- **Where do sign-up/sign-in screens live?** `docs/architecture.md` already answers this — "Authentication entry points" / "Early-access and registration flows" are `apps/site` responsibilities; "User onboarding" is `apps/platform`'s. So: pre-auth screens in `apps/site`, post-auth onboarding (workspace/project creation) in `apps/platform`.
- **Does registration touch billing/trial credits?** No. `docs/roadmap.md` puts "Trial credits for new users" under Phase 10 (Monetize); `product.md`'s Open Questions leaves the policy unresolved; ADR 008 keeps billing its own service. Phase 3 stays billing-unaware; `services/identity` just publishes a `WorkspaceCreated` event for Phase 10 to subscribe to later.

---

## Track B — Backend & Infrastructure (built)

### ADRs (`docs/decisions/009-cognito-identity-provider.md`, `docs/decisions/010-single-table-key-convention.md`)

**ADR 009 — Cognito as identity provider, provider-specific federation strategy.**
One Cognito User Pool per stage (no Identity Pool — not needed until browser-direct AWS credential vending, which Phase 3 doesn't do). Per-method strategy:
- Email/password: the frontend calls Cognito's public client directly (SRP) — password never reaches Zerverless's backend.
- Google: real Cognito OIDC federation, Hosted UI domain used only as an invisible redirect relay (`identity_provider=Google`) — user only ever sees Google's consent screen, never Cognito's own form.
- GitHub: **not** a Cognito-native IdP (GitHub issues OAuth access tokens, not OIDC ID tokens — no OIDC discovery/SAML for consumer sign-in). The frontend redirects to GitHub directly; `services/identity`'s `github-exchange` endpoint exchanges the code server-side and mints Cognito tokens via Cognito's custom-auth Lambda triggers (`DefineAuthChallenge`/`CreateAuthChallenge`/`VerifyAuthChallengeResponse` + `AdminInitiateAuth`/`AdminRespondToAuthChallenge`).
- MFA: `OPTIONAL`, TOTP only (no SMS/Pinpoint setup). Per-permission MFA *enforcement* is Phase 7.

**ADR 010 — Single-table key convention: `<ROOT>#<id>#<ENTITY_TYPE>` partition keys.**
`PK = WORKSPACE#<id>#<ENTITY_TYPE>` for workspace-owned entities, `PK = USER#<id>` for User. Makes ADR 007's per-service entity-type write restriction expressible as a static `dynamodb:LeadingKeys` `StringLike` IAM condition.

### Shared packages (`packages/*`)

- `packages/domain` — User/Workspace/Membership/Project/Environment types + invariants (role ranking, last-owner guard, `slugify`).
- `packages/contracts` — Zod schemas + inferred types for every request/response body and the `WorkspaceCreated` event payload.
- `packages/validation` — shared Zod primitives (email, slug, name lengths, password shape).
- `packages/config` — typed env var loader; `identityServiceEnvSchema` is the concrete contract every `services/identity` Lambda validates at cold start.
- `packages/observability` — Lambda Powertools Logger/Tracer/Metrics factory + correlation-id extraction.
- `packages/aws` — DynamoDB `DocumentClient`/`Table` wrapper (`TableClient` interface + `ConditionalCheckFailedError`), the ADR 010 key builders, and an EventBridge `publishEvent` helper.
- `packages/testing` — entity factories (`makeUser`, `makeWorkspace`, ...) and `InMemoryTable`, an in-process fake implementing `TableClient` — chosen over DynamoDB Local so tests need no Docker/Java.
- `packages/auth` — `requireWorkspaceRole`/`assertWorkspaceRole`, the shared domain policy every handler evaluates (docs/architecture.md's "shared domain policies rather than repeated inside individual API handlers").
- `packages/brand` — `scripts/generate-tokens.ts` parses `/brand/colors/tokens.css` at build time into `src/tokens.generated.ts` (never hand-copied), plus `src/tokens.css` as a pure `@import` re-export for CSS/PostCSS consumers.
- `packages/sdk` — `createIdentityClient({ baseUrl, getAccessToken })`, a typed client covering every `services/identity` endpoint, validating each response against the same Zod schema the backend returns.

### Infrastructure (`infrastructure/src/stacks/*`, instantiated in that order in `infrastructure/bin/app.ts`)

1. `FoundationStack` (pre-existing) — one SSM marker parameter per stage.
2. `DataStack` — the shared single table (`PK`/`SK` + `GSI1`), pay-per-request, PITR + retain-on-delete on `prod` only.
3. `IdentityStack` — the Cognito User Pool (ADR 009 config), Hosted UI domain (Google-relay only), Google IdP, Secrets Manager placeholders for Google/GitHub OAuth credentials (populated out-of-band, never by CDK), the public web app client, **and the five Cognito Lambda triggers** (`pre-sign-up`, `post-confirmation`, `define-auth-challenge`, `create-auth-challenge`, `verify-auth-challenge-response`) — see the Status section above for why these live here rather than in the service stack.
4. `ApiStack` — the single shared HTTP API + its Cognito JWT authorizer.
5. `EventsStack` — one EventBridge bus (`WorkspaceCreated` is published here; no rules/consumers yet).
6. `IdentityServiceStack` — the GitHub sign-in bridge (`github-exchange`) and the six workspace/project CRUD Lambdas, each IAM-scoped per ADR 010, routed onto `ApiStack`'s `HttpApi`.

### `services/identity` (the backend Lambda source, deployed by the stacks above)

Handlers in `services/identity/src/handlers/`: `pre-sign-up`, `post-confirmation`, `define-auth-challenge`, `create-auth-challenge`, `verify-auth-challenge-response`, `github-exchange`, `create-workspace`, `list-workspaces`, `invite-member`, `create-project`, `list-projects`, `get-project`. Repositories in `src/repositories/` wrap `TableClient` per entity. `src/http/` holds the shared response/error/auth-context helpers every HTTP handler uses. `src/auth/github-client.ts` is the GitHub OAuth code-exchange client.

Access patterns (PK/SK/GSI1) — implemented exactly as specified:

| Entity | PK | SK | GSI1PK / GSI1SK | Purpose |
|---|---|---|---|---|
| User | `USER#<userId>` (Cognito `sub`) | `PROFILE` | `EMAIL#<email>` / — | Email lookup for invites/dedup |
| Workspace | `WORKSPACE#<id>#METADATA` | `METADATA` | `SLUG#<slug>` / — | Slug uniqueness + lookup |
| Membership | `WORKSPACE#<id>#MEMBERSHIP` | `USER#<userId>` | `USER#<userId>` / `WORKSPACE#<id>` | "Workspaces for this user" on sign-in |
| Project | `WORKSPACE#<id>#PROJECT` | `PROJECT#<projectId>` | `PROJECT#<projectId>` / `PROJECT#<projectId>` | Resolve `workspaceId` from bare `projectId` later |
| Environment | `WORKSPACE#<id>#ENVIRONMENT` | `PROJECT#<projectId>#ENV#<envName>` | none yet | `begins_with` per project; `awsAccountId` GSI added in Phase 4 |

Project creation auto-creates both `dev`/`prod` Environment rows. Explicit simplifications, all called out in code comments: no password ever proxies through the backend; invite-by-email requires the invitee to already have an account; workspace slug collisions are disambiguated with a random suffix rather than rejected; dynamic per-request DynamoDB scoping beyond the static entity-type IAM restriction is deferred (the key scheme supports adding it later without a migration).

### API surface (current, post-ADR-011 — behind `ApiStack`'s JWT authorizer; no public routes remain, since sign-in now happens entirely on Cognito's Hosted UI, not through `services/identity`)

| Method | Path | Handler |
|---|---|---|
| POST | `/workspaces` | `create-workspace` |
| GET | `/workspaces` | `list-workspaces` |
| POST | `/workspaces/{workspaceId}/members` | `invite-member` |
| POST | `/workspaces/{workspaceId}/projects` | `create-project` |
| GET | `/workspaces/{workspaceId}/projects` | `list-projects` |
| GET | `/workspaces/{workspaceId}/projects/{projectId}` | `get-project` |

### Track B verification (all passed)

`pnpm lint && pnpm typecheck && pnpm test && pnpm build` green at root (20 turbo tasks, 100+ tests). `pnpm infra:synth`-equivalent (`npx cdk synth --context stage=<dev|prod>`) succeeds for both stages across all six stacks, including real esbuild Lambda bundling (no Docker needed). **Not yet deployed** — `pnpm infra:diff`/`infra:deploy` need real AWS credentials and a human approval step per ADR 005; see the wrap-up report for the exact manual steps required before a `dev` deploy (populating the Google/GitHub OAuth secrets, registering a GitHub OAuth App, confirming callback URLs).

---

## Track A — Web, Platform & CLI (user-owned; not built here)

### `apps/site` — marketing site, docs (post-ADR-011: no auth screens needed)
Next.js + Tailwind + Fumadocs/MDX, using `packages/brand`'s `tokens.css` re-export. Full UI foundation/kit first, then marketing components incrementally. Pages: landing, `/pricing`, legal stubs, `/docs`. No sign-up/sign-in/forgot-password/verify-email pages — ADR 011 moved sign-in entirely to Cognito's Hosted UI. The only auth-related thing `apps/site` needs is a "Sign in" / "Get started" link/button pointing at the Hosted UI's `/login` endpoint (or, simpler, a link straight to `apps/platform`, which itself redirects to Hosted UI when there's no session).

### `apps/platform` — authenticated shell + onboarding (built)

Vite + React 19 + Cloudscape + TanStack Router/Query, per plan. Themed with `@zerverless/brand`'s `tokens` (colors) + self-hosted Inter — colors/typeface only, per `docs/design-system.md`'s Scope rule that the rest of that document (folded-paper motif, custom UI kit, marketing type scale) is site-only, not the console.

Owns the entire auth flow: `auth/` (PKCE verifier/challenge, Hosted UI redirect URL builder, token exchange, `sessionStorage`-backed session — chosen over pure in-memory so a page refresh mid-flow doesn't force a full Hosted-UI redirect) + `/auth/callback`. `lib/sdk.ts` wires `auth/session.ts`'s `getAccessToken` into `createIdentityClient` — the exact mechanism-agnostic seam this doc's Track B section describes. No refresh-token exchange in this slice: an expired access token forces a re-login rather than a silent refresh.

Routes (file-based, TanStack Router): `/` (session/workspace-state dispatcher), `/auth/callback`, and everything else behind an `_authenticated` pathless layout (`TopNavigation` + `AppLayout` shell, session guard) — `/onboarding/create-workspace`, `/onboarding/create-project`, `/onboarding/next-steps`, `/workspaces`. `/workspaces` and reusing `next-steps` as an existing project's ongoing landing page are additions beyond the literal Goal statement — without them a returning user with existing data had no route to land on except re-running onboarding.

36 unit/component tests (vitest + React Testing Library + jsdom), covering the PKCE math against the RFC 7636 known vector, the auth callback's success/state-mismatch/exchange-failure paths, both creation forms' validation/success/error-code paths (including `create-project`'s `INSUFFICIENT_ROLE`/`NOT_A_MEMBER` permission message), and the hub's empty/populated states. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green.

**Known gaps, not fixed here:**
- `IdentityStack` exports the User Pool id/client id via SSM but not the Hosted UI's own domain (an AWS-generated prefix on `dev`) — `VITE_COGNITO_HOSTED_UI_DOMAIN` has to be looked up manually post-deploy and hand-set, not computed. Infra change, out of scope for `apps/platform` itself.
- No hosting/deploy stack exists for `apps/platform` yet (no S3/CloudFront or equivalent in `infrastructure/`) — `app.zerverless.com` is reserved in `stage.ts` but nothing serves it. The app has only been run locally (`pnpm dev`), never against a real deployed `dev` stack, so the auth flow and API calls are implemented-and-tested but not end-to-end verified against live Cognito/API Gateway.

### `apps/cli` — explicitly deferred
Not in roadmap Phase 3's Build list or Done criteria. Build it in whichever phase first needs "workspace/project selection" for automation.

### Track A verification
`tests/e2e` (Playwright) covering registration, workspace creation, project creation — run against a real `dev`-stage deploy (isolated test Cognito pool + table, never prod). Manual check against `docs/design-system.md`'s layout/accessibility rules. **Not done yet** — blocked on the hosting-infra gap above; `apps/platform`'s own unit/component test suite (see above) is what currently exists.

---

## Explicit out of scope (either track)

AWS account connection / STS / IAM roles (Phase 4); GitHub *repository* connection (Phase 4); any `services/billing` logic or billing-shaped entity (Phase 10); MFA *enforcement* by permission (Phase 7); invite-before-registration; dynamic per-request DynamoDB session scoping beyond the static IAM restriction; `packages/ui`, React Flow, Monaco, `packages/agent`, `packages/blueprints`, `packages/checks`, `packages/billing`, `packages/workload-model` (no Phase 3 consumer); Google/GitHub sign-in (ADR 011 — dropped, not deferred; re-adding either is real work, not a flag flip); a custom-styled Hosted UI (Cognito supports logo/CSS customization — not done now).

Custom domains/Route 53/ACM for `prod` **are** built (`DnsStack`, `app`/`api`/`auth`.zerverless.com, real hosted zone already registered) — not out of scope anymore, just not deployed yet (waiting on Track A, see Status).

## Phase-wide Definition of Done

- [x] Track B: all backend/infra code built, tested, synth-verified.
- [x] Track B deployed to a real `dev` AWS account.
- [ ] Track B deployed to `prod` — waiting on Track A being ready.
- [ ] Visitor can understand the product from `apps/site`'s landing page — Track A, in progress on another branch.
- [x] `apps/platform`'s onboarding code (sign-in flow, create-workspace, create-project, next-steps, workspaces hub) built and unit/component-tested — not yet run against a real deployed `dev` stack (see `apps/platform` section above).
- [ ] Email/password sign-in verified end-to-end via Cognito Hosted UI against the real `dev`-stage pool — code complete, needs a hosting deploy of `apps/platform` first (no S3/CloudFront stack exists yet).
- [ ] Workspace creation, project creation verified end-to-end through a deployed `apps/platform` — code complete, same blocker as above.
- [x] `next-steps` screen present.
- [ ] `pnpm test:e2e` green against `dev` — Track A, after `apps/platform` is deployed.
- [ ] `pnpm infra:diff` reviewed, `pnpm infra:deploy` run manually against `dev` before `pnpm infra:deploy:prod`.
