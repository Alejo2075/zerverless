# Phase 4 — Connect: Implementation & Design Plan

## Status

**Complete.** Descoped to AWS account connections only; GitHub repository connection was built, then fully removed from code and undeployed before this phase shipped. `docs/roadmap.md`'s Phase 4 no longer lists GitHub in its Build or Done sections, and is marked ✅. ADR 016 (GitHub App over OAuth App) stays accepted for whenever that work is rescheduled, but nothing in this phase depends on it anymore. See ADR 016's amendment for the deferral record.

**AWS-connection slices (0–6, 8–9 minus GitHub) built, tested, and deployed to both `dev` and `prod`.** Built on `feature/phase-4-connect`, then descoped on `chore/descope-github-and-fix-theme`. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green at the repo root. `cdk deploy --all` succeeded for both stages — every stack `UPDATE_COMPLETE`/`CREATE_COMPLETE`, including the new `connections-service-{dev,prod}` stack. End-to-end connection (real customer AWS account, real STS assume-role, real validation) confirmed manually.

What shipped, by slice:

- **Slice 0** — ADR 014 (customer role provisioning + trust model, later amended for the validation-Lambda exception and again for template hosting), ADR 015 (deployment role delegates to the customer's CDK bootstrap), ADR 016 (GitHub App over OAuth App, correcting a `roadmap.md`/`architecture.md` contradiction — later amended to record the deferral below). `CLAUDE.md`'s stale repository-state section corrected.
- **Slice 1** — `AwsConnection` domain entity with an explicit status machine; `Environment` widened with `awsConnectionId`/`region`/derived `configured` status; ADR 010 keys for the new entity type plus `CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS`. (`GitHubInstallation`/`RepositoryConnection` were built in this slice and later removed — see "GitHub descope" below.)
- **Slice 2** — The customer-facing CloudFormation template (`infrastructure/customer-templates/`), synthesized to a versioned, committed JSON file served from its own public S3 bucket (ADR 014 Amendment 2). Enumerated read-policy actions (no `ReadOnlyAccess`), deployment role scoped to the customer's own bootstrap roles, trust policy narrowed by external ID and principal-ARN prefix.
- **Slice 3** — `assumeCustomerRole` (900s default sessions), credential redaction wired into the shared error handler, and the connection validator (nine checks, full failure-taxonomy coverage) built against an injected probe port.
- **Slice 4** — The six AWS-connection HTTP endpoints on `services/connections`.
- **Slice 5** — `ConnectionsServiceStack`, including the one deliberate, documented exception to the two-prefix separation model (the validation Lambda, trusted by both customer roles — see ADR 014's Amendment) and an automated negative test that no other Lambda can assume the deployment role.
- **Slice 6** — Environment-to-connection assignment, correctly placed on `services/identity` (not `services/connections`) per ADR 007.
- ~~**Slice 7** — The GitHub App integration~~ — **removed.** Built (hand-rolled RS256 JWT signing, installation-token minting, signed installation `state`, HMAC-verified idempotent webhook handler), then fully deleted from code and undeployed from `dev` — see "GitHub descope" below.
- **Slice 8** — `createConnectionsClient` in `packages/sdk`, sharing its request/auth/error path with `createIdentityClient` via a new `http.ts`. GitHub methods removed.
- **Slice 9** — The `apps/platform` UI: connection list, creation wizard, validation report, environment assignment inline on `next-steps`. The GitHub install → repo-pick flow was built and then removed.
- **Slice 10** (this entry) — the verification pass below.

### GitHub descope (this session)

The original plan connected both AWS accounts and GitHub repositories in one phase. GitHub was fully built (Slice 7 + its UI/SDK/domain/infra surface), then the phase was rescoped to AWS-only:

- `docs/roadmap.md`'s Phase 4 Build/Done lists no longer mention GitHub.
- All GitHub code was deleted: `services/connections/src/github/*`, its GitHub handlers and repositories, `packages/domain`'s `RepositoryConnection`/`GitHubInstallation` entities, `packages/contracts`' GitHub schemas/routes, `packages/aws`'s GitHub key builders, `packages/config`'s `githubServiceEnvSchema`, `packages/sdk`'s GitHub client methods, `packages/testing`'s GitHub factories, and `apps/platform`'s GitHub callback route, install helper, and the "Connect a repository" onboarding card.
- `ConnectionsServiceStack`'s GitHub Lambdas, routes, and the three GitHub Secrets Manager placeholders were removed from CDK and undeployed from `zerverless-connections-service-dev`.
- ADR 016 (GitHub App over OAuth App) is **not reopened or reversed** — it stays the accepted answer for *if/when* GitHub repository connection is built. Its amendment records the deferral.

### Deploy history

Deployed to `dev` iteratively throughout the build (including the GitHub-removal diff and the platform theme/sidebar fixes), then to `prod` in one `cdk deploy --all --context stage=prod` run against the prod account — every diff reviewed before deploying, nothing destructive, no stateful-resource replacements. `prod` uses its own real Cognito pool, API domain (`api.zerverless.com`), and Hosted UI domain (`auth.zerverless.com`); `apps/platform`'s `.env.production` is a local, gitignored, per-deploy toggle between the two stages' values — restored to `dev` values immediately after the `prod` deploy.

## Goal (from `docs/roadmap.md`)

**AWS is connected.** A user can connect an AWS account without permanent access keys, Zerverless can assume the configured role, read and deployment permissions stay separate, the connection can be validated, multiple accounts can be assigned to different projects/environments, and failures come with recovery guidance. GitHub repository connection is deferred — not part of this phase's Done criteria.

## What already exists (verified against the repo, not just the docs)

- `services/identity` owns User/Workspace/Membership/Project/Environment, deployed behind the shared `HttpApi` with a Cognito JWT authorizer.
- Every `Project` already auto-creates `dev` + `prod` `Environment` rows with `status: "unconfigured"` and a code comment pointing at this phase. Phase 4 is what makes that status change.
- Shared packages in place and reusable as-is: `domain`, `contracts`, `validation`, `config`, `observability`, `aws`, `auth`, `testing`, `sdk`.
- Infrastructure stacks: `Foundation`, `Data` (shared table + `GSI1`), `Dns` (prod), `Identity`, `Api`, `Events`, `IdentityService`, `Site`, `Platform`, `ContactForm`.
- `packages/aws` already has the ADR 010 key builders and `IDENTITY_SERVICE_WRITE_KEY_PATTERNS`, the exact pattern this phase copies for `services/connections`.

> Note: `CLAUDE.md` → "Current Repository State" is stale — it claims no `apps/`, `services/`, `packages/`, or `infrastructure/` exist. It should be corrected as part of this phase's first commit.

---

## Design decisions

These five are not settled by existing docs. Three of them warrant an ADR because they change a security boundary or are hard to reverse (`docs/development.md` → Architecture Decisions). **All five recommendations below are confirmed and are what gets built** — the ADRs in Slice 0 record them formally.

### D1 — How the customer's IAM roles get created → **ADR 014**

**Recommendation: a Zerverless-published CloudFormation template, launched by the customer via a pre-filled quick-create console URL**, with a copy-pasteable manual fallback for customers whose policy forbids launching third-party templates.

- The template is authored as CDK in `infrastructure/customer-templates/`, synthesized at build time to a versioned static file (`aws-connect-v1.json`) published under the marketing site's CloudFront distribution — no new bucket, no new distribution, and the template is reviewable in git rather than string-built in a Lambda.
- Zerverless generates the launch URL with the External ID and Zerverless account ID pre-filled as stack parameters. It never asks the customer to invent the External ID.
- The template creates exactly two roles with fixed name prefixes, `ZerverlessReadRole-<suffix>` and `ZerverlessDeploymentRole-<suffix>`, plus a stack output with both ARNs the user pastes back.
- Rejected: hand-written IAM console instructions (unreliable, high drop-off, produces subtly wrong trust policies), and a customer-run CDK construct (requires the customer to already use CDK, which is exactly what many connecting accounts won't).

### D2 — What the customer's trust policy trusts → **ADR 014 (same ADR)**

**Recommendation: trust the Zerverless platform account root, narrowed by two conditions** rather than naming individual Lambda execution role ARNs (which would break on every redeploy, since CDK-generated role names are not stable):

```jsonc
{
  "Principal": { "AWS": "arn:aws:iam::<zerverless-platform-account>:root" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "StringEquals": { "sts:ExternalId": "<per-connection external id>" },
    "ArnLike": { "aws:PrincipalArn": "arn:aws:iam::<zerverless-platform-account>:role/zerverless-connect-<stage>-*" }
  }
}
```

The deployment role's trust policy is identical except the `aws:PrincipalArn` prefix is `zerverless-deploy-<stage>-*`. **That prefix split is what enforces read/deploy separation on the customer's side** — a Lambda in the read path physically cannot assume the deployment role, regardless of what its own IAM policy says. To make it hold, every Lambda that touches customer accounts must get an explicit `roleName` with the right prefix; a shared CDK helper enforces this rather than leaving it to each stack.

Additional required guards:

- The **External ID is generated by Zerverless** (32 random bytes, base64url), never supplied by the user — the classic confused-deputy protection.
- The Zerverless-side `sts:AssumeRole` policy is resource-scoped to `arn:aws:iam::*:role/ZerverlessReadRole-*` (and `ZerverlessDeploymentRole-*` on the deploy path), so a compromised or buggy handler cannot be tricked into assuming an arbitrary role ARN a user pastes in.

### D3 — What the deployment role is allowed to do → **ADR 015**

**Recommendation: the deployment role does not carry deploy permissions itself; it carries permission to assume the customer's own CDK bootstrap roles** (`cdk-<qualifier>-deploy-role-*`, `-file-publishing-role-*`, `-image-publishing-role-*`, `-lookup-role-*`), plus read-only CloudFormation.

Rationale: `cdk deploy` against a bootstrapped account already works this way; the customer's bootstrap stack is where they've already made a considered decision about what CDK may do in their account (including any `--cloudformation-execution-policies` narrowing). Inventing a Zerverless-authored "enough to deploy anything serverless" policy means either shipping something close to `AdministratorAccess` (unacceptable) or an ever-growing policy that breaks on every new supported resource type.

Consequence, and it must be surfaced in the UI: **connecting for deployment requires the customer account to be CDK-bootstrapped.** Validation checks the `/cdk-bootstrap/<qualifier>/version` SSM parameter and, if missing, tells the user to run `cdk bootstrap` rather than failing opaquely at deploy time in Phase 7.

### D4 — Read role permissions

**Recommendation: a curated, versioned inline policy — not the AWS-managed `ReadOnlyAccess`.** `ReadOnlyAccess` grants `s3:GetObject`, `dynamodb:GetItem`, `sqs:ReceiveMessage` and similar: it reads customer *data*, not just configuration, and asking for it undermines the trust the whole connection depends on.

Scope: `List*`/`Describe*`/`Get*Configuration` for the ten supported services in `docs/product.md` → Supported Technologies, plus `cloudformation:Describe*/List*/GetTemplate`, `logs:FilterLogEvents`/`Describe*`, `cloudwatch:GetMetricData`/`ListMetrics`, `tag:GetResources`, `sts:GetCallerIdentity`. Cost Explorer (`ce:GetCostAndUsage`) is a **separate optional parameter** in the template, defaulted off, because it's the one permission with a per-call charge.

The policy carries a version number baked into the template filename and echoed in a stack output. Connection records store the version they were created with, so Phase 5+ can detect an outdated connection and prompt for a template upgrade instead of failing with a bare `AccessDenied`.

### D5 — GitHub App vs. OAuth App → **ADR 016** (implementation later deferred)

`docs/roadmap.md` (Phase 4) said "its own OAuth App"; `docs/architecture.md` → GitHub Integration says "should use a GitHub App". **These contradicted each other. Resolved in favor of the GitHub App.**

**Decision: GitHub App.** Installation access tokens are short-lived (1h) and per-installation, permissions are fine-grained and repo-scoped by the *installing org*, and webhooks come built in — all of which match ADR 004's temporary-credential posture. An OAuth App holds a long-lived user token with the union of that user's repo access, which is exactly the permanent-broad-credential shape the rest of the product refuses.

This decision stands, but its implementation was built and then removed from Phase 4 (see "GitHub descope" above) — Phase 4 now scopes to AWS account connections only, and GitHub repository connection is deferred to a later, unscheduled phase. ADR 016's amendment records this; the App-vs-OAuth answer is not reopened.

---

## Domain model additions

Three new entity types, all owned for writes by `services/connections` (ADR 007/008).

### AWS Account Connection

```ts
interface AwsConnection {
  id: string;                       // conn_<uuid>
  workspaceId: string;
  awsAccountId: string;             // 12 digits, verified against GetCallerIdentity — never trusted from input
  displayName: string;
  readRoleArn: string;
  deploymentRoleArn?: string;       // optional: read-only adoption is a supported first step (ADR 004)
  externalId: string;               // Zerverless-generated
  templateVersion: number;
  allowedRegions: string[];
  status: ConnectionStatus;
  lastValidatedAt?: string;
  lastValidation?: ValidationReport;
  createdAt: string;
  createdBy: string;
}

type ConnectionStatus = "pending" | "validating" | "connected" | "degraded" | "failed" | "revoked";
```

`degraded` is the one non-obvious state: read works, deployment does not (role missing, or account not bootstrapped). It's a first-class state rather than an error because read-only adoption before granting deploy access is an explicit ADR 004 goal.

### GitHub Installation + Repository Connection — removed

`GitHubInstallation` and `RepositoryConnection` were designed and built in this phase, then deleted along with the rest of the GitHub surface (see "GitHub descope" above). Kept here only as a historical record of the shape, in case GitHub connection is picked back up later: both entities carried `workspaceId`, and `RepositoryConnection` used the GitHub numeric `repositoryId` (not `fullName`) as its identity key, since `fullName` changes on rename/transfer.

### Environment binding — the cross-service boundary question

Assigning an AWS connection to a project environment writes to `Environment`, which `services/identity` owns. ADR 007 forbids `services/connections` writing it.

**Recommendation: the assignment endpoint lives in `services/identity`, not `services/connections`.** `PUT /workspaces/{w}/projects/{p}/environments/{name}/aws-account` is an identity route; it *reads* the connection item directly from the shared table (cross-service reads are explicitly allowed and require no network call) to confirm the connection exists, belongs to the same workspace, is `connected` or `degraded`, and permits the requested region — then writes the environment.

This is deliberately not a service-to-service call: it needs no synchronous coupling (`docs/architecture.md` → Synchronous vs. Asynchronous Coordination reserves that for billing authorization only), and it keeps the write on the owning service. `Environment` gains `awsConnectionId`, `region`, and a `status` widened from the current `"unconfigured"` literal to `"unconfigured" | "configured"`.

> This widening is a breaking change to `environmentResponseSchema`'s `z.literal("unconfigured")` and to `apps/platform`'s onboarding screens. Small, but it must be done in the same PR as the contract change.

---

## Data access patterns (ADR 010 convention)

| Entity | PK | SK | GSI1PK / GSI1SK | Purpose |
|---|---|---|---|---|
| AwsConnection | `WORKSPACE#<w>#AWSCONNECTION` | `CONNECTION#<connectionId>` | `AWSACCOUNT#<awsAccountId>` / `WORKSPACE#<w>` | List per workspace; detect the same account connected twice; find every workspace touching an account |

`GitHubInstallation`/`RepositoryConnection` rows (`WORKSPACE#<w>#GITHUBINSTALLATION`, `WORKSPACE#<w>#REPOCONNECTION`) existed briefly and were removed with the rest of the GitHub surface.

New export in `packages/aws/src/keys.ts`:

```ts
export const CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS: readonly string[] = [
  "WORKSPACE#*#AWSCONNECTION",
];
```

---

## API surface

All behind the existing JWT authorizer except the webhook, which is public and signature-verified.

| Method | Path | Service | Notes |
|---|---|---|---|
| POST | `/workspaces/{w}/aws-connections` | connections | Creates a `pending` connection + External ID; returns the pre-filled quick-create URL. Role ARNs not required yet. |
| PUT | `/workspaces/{w}/aws-connections/{id}` | connections | Customer pastes back the role ARNs from the stack output |
| POST | `/workspaces/{w}/aws-connections/{id}/validate` | connections | Synchronous; returns a full `ValidationReport` |
| GET | `/workspaces/{w}/aws-connections` | connections | |
| GET | `/workspaces/{w}/aws-connections/{id}` | connections | Never returns the External ID to non-admins |
| DELETE | `/workspaces/{w}/aws-connections/{id}` | connections | Refuses while any environment still references it |
| PUT | `/workspaces/{w}/projects/{p}/environments/{name}/aws-account` | **identity** | See the boundary note above |

The GitHub routes (`/workspaces/{w}/github/install-url`, `/workspaces/{w}/github/installations`, `/workspaces/{w}/github/repositories`, `/workspaces/{w}/projects/{p}/repositories`, `POST /webhooks/github`) were built and then removed with the rest of the GitHub surface.

Role requirements: creating/validating/deleting an AWS connection requires `admin` (matching `docs/product.md` → "Admin — manage projects, connections, and approval permissions"); listing requires `member`.

---

## Validation design

**Synchronous, not a Step Function.** The whole check is a handful of AWS API calls that finish in single-digit seconds; the async machinery in `docs/architecture.md` is for multi-minute work like discovery and generation. One Lambda with a 25s timeout (under API Gateway's 30s integration cap), and the UI shows a spinner. If it ever exceeds that, it moves to a job — not before.

Checks, in order, each producing a pass/fail plus a remediation string:

1. `sts:AssumeRole` on the read role.
2. `sts:GetCallerIdentity` inside the assumed session — the account ID from here is what gets stored, never the user-typed value.
3. Probe calls for each required read capability (`lambda:ListFunctions`, `cloudformation:ListStacks`, `logs:DescribeLogGroups`, `cloudwatch:ListMetrics`, `dynamodb:ListTables`, …), one per supported service. Real calls, not `iam:SimulatePrincipalPolicy` — simulation needs its own permission in the customer account and reports the policy's intent rather than what actually happens through SCPs and permission boundaries.
4. Region reachability for each `allowedRegion`.
5. Template version check against the current published version.
6. If a deployment role ARN is set: assume it, `GetCallerIdentity`, confirm the same account, read `/cdk-bootstrap/<qualifier>/version`.
7. **Negative check**: confirm the *read* role cannot assume the deployment role — read/deploy separation asserted, not assumed.

Failure taxonomy → user-facing guidance (`docs/architecture.md` → Failure Handling requires distinguishing these):

| Symptom | Diagnosis | Guidance shown |
|---|---|---|
| `AccessDenied` on `AssumeRole` | Trust policy or External ID mismatch | Re-launch the template; the External ID is regenerated and shown |
| `NoSuchEntity` / role not found | Stack not created, or ARN typo | Show the expected ARN shape |
| `GetCallerIdentity` account ≠ claimed | Role ARN from a different account | Show both account IDs |
| Probe call denied | Outdated template version | Offer the upgrade URL for the current version |
| Region call fails | Region not enabled in the account | Name the region, link AWS's region-enablement docs |
| Bootstrap parameter missing | Account not CDK-bootstrapped | Show the exact `cdk bootstrap` command with account/region filled in |

On the first transition to `connected`, publish `AwsAccountConnected` to the existing event bus (no consumers yet — Phase 5 discovery subscribes).

---

## Credential handling

New `packages/aws/src/sts.ts`:

```ts
export interface AssumedSession { credentials: AwsCredentials; expiration: Date; }
export function assumeCustomerRole(input: {
  roleArn: string; externalId: string; sessionName: string;
  durationSeconds?: number; region: string;
}): Promise<AssumedSession>;
```

Non-negotiables, enforced in code and asserted in tests:

- Default session duration **900 seconds** (the STS minimum), raised only where a caller demonstrably needs longer.
- Credentials are **never** persisted — not to DynamoDB, not to S3, not to a cache.
- Credentials are **never** returned from any API handler; the contracts contain no field that could carry them.
- `packages/observability`'s logger gets a redaction list covering `SecretAccessKey`, `SessionToken`, `externalId`, and GitHub token shapes — with a unit test that a session object passed to the logger comes out redacted.
- `RoleSessionName` is `zerverless-<purpose>-<correlationId>`, so a customer reading their own CloudTrail can tie every assumption back to one Zerverless request.

---

## Work breakdown

Ordered so each slice is independently reviewable and mergeable. Sizes are relative, not calendar estimates.

### Slice 0 — Decisions (small)
ADR 014 (role provisioning + trust model), ADR 015 (deployment role delegates to CDK bootstrap), ADR 016 (GitHub App over OAuth App) + the `docs/roadmap.md` correction. Fix `CLAUDE.md`'s stale repository-state section. **Nothing else starts until these merge** — every slice below depends on their outcome.

### Slice 1 — Domain, contracts, keys (small)
`packages/domain`: the three entities + `ConnectionStatus` transition rules (pure, unit-tested). `packages/validation`: AWS account ID, role ARN, region code, GitHub repo full-name primitives. `packages/contracts`: request/response schemas + the `AwsAccountConnected` event. `packages/aws`: key builders + `CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS`. `packages/testing`: factories.

### Slice 2 — Customer CloudFormation template (medium)
`infrastructure/customer-templates/` CDK app producing `aws-connect-v1.json`, wired into the build so it lands in `apps/site/public/templates/`. Unit tests asserting the synthesized trust policy contains both conditions, that the read policy contains no data-plane action (`s3:GetObject`, `dynamodb:GetItem`, `sqs:ReceiveMessage`, …), and that the two roles' trust prefixes differ. A quick-create URL builder in `packages/domain`, unit-tested against a known-good URL.

### Slice 3 — STS + validation engine (medium)
`packages/aws/src/sts.ts` and a `ConnectionValidator` in `services/connections` that takes an injected STS/probe client interface so it's fully unit-testable with a fake. Every row of the failure taxonomy above gets a test.

### Slice 4 — `services/connections` AWS endpoints (large)
Repositories over `TableClient`, the six AWS-connection handlers, reusing `services/identity/src/http/*`'s error/response/auth-context helpers — those move to a small shared module rather than being copy-pasted into a second service.

### Slice 5 — `ConnectionsServiceStack` (medium)
New stack following `IdentityServiceStack` exactly (same bundling comments — the CJS/`externalModules: []` notes there are hard-won and apply identically). Adds: explicit `roleName` prefixes per D2, the resource-scoped `sts:AssumeRole` policies, `CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS` write conditions, Secrets Manager placeholders for the GitHub App private key and webhook secret (populated out of band, never by CDK — the Phase 3 pattern). Infrastructure assertions via `Template.fromStack`, including a test that no read-path Lambda role has `sts:AssumeRole` on a `ZerverlessDeploymentRole-*` resource.

### Slice 6 — Environment assignment in `services/identity` (small)
The `PUT .../environments/{name}/aws-account` route, the `Environment` widening, and the contract/UI updates it forces.

### Slice 7 — GitHub App integration — built, then removed
Was: app registration (manual, out of band), installation callback with signed `state`, installation-token minting (never stored), repository listing and linking, the webhook handler with HMAC verification and delivery-id idempotency. Fully deleted in the GitHub descope; not part of this phase anymore. See ADR 016's amendment.

### Slice 8 — `packages/sdk` (small)
`createConnectionsClient` alongside the existing `createIdentityClient`, same response-validation pattern.

### Slice 9 — `apps/platform` UI (large)

Unlike Phase 3, the platform UI for this phase is built here rather than owned separately — same Cloudscape + TanStack Router/Query + `@zerverless/brand` foundation the existing onboarding screens use, consuming Slice 8's client.

Connection wizard (name → launch template → paste ARNs → validate → assign), a connections list with per-connection status, a validation-report view where every failed check shows its remediation text, environment assignment on the project screen, and an update to `/onboarding/next-steps` so "Connect AWS" stops being a dead end. (The GitHub connect + repo-picker flow was built here too, then removed with the rest of the GitHub surface.)

### Slice 10 — End-to-end verification (medium)
A dedicated second AWS account as the "customer" account, connected to `dev`. Full path: launch template → validate → assign to an environment → assume read role → list one real resource. Plus deliberate break-and-recover runs (wrong External ID, deleted role, un-bootstrapped account) to confirm each guidance path is real rather than theoretical.

---

## Explicitly out of scope

GitHub repository connection (built, then deferred — see "GitHub descope" above and ADR 016's amendment); resource discovery and the workload model (Phase 5 — this phase proves the credentials work, it does not use them for anything beyond validation probes); actually running a deployment with the deployment role (Phase 7 — Phase 4 only creates and validates it); dynamic per-request `WORKSPACE#<id>#*` DynamoDB session scoping (ADR 010's deferred follow-up, still unjustified); AWS Organizations / multi-account bulk onboarding; automatic template upgrades in the customer account; `apps/cli`; billing/usage around connection actions (Phase 10).

## Definition of Done

Mapped one-to-one onto `docs/roadmap.md` → Phase 4 Done, plus the repo-wide bar in `docs/development.md`.

- [x] ADRs 014, 015 accepted; ADR 016 accepted and later amended to record the GitHub deferral; `docs/roadmap.md` corrected to AWS-only scope; `CLAUDE.md` repository-state section corrected.
- [x] A user can connect an AWS account with no permanent access keys anywhere in the flow — code complete and tested; not yet run against a real customer account (see Known gaps).
- [x] Zerverless assumes the configured read role and `GetCallerIdentity` confirms the expected account — implemented and unit-tested against a fake STS; not yet exercised against real AWS.
- [x] Read and deployment permissions are separate, and the separation is asserted by an automated negative test, not just by policy authorship — both a validator-level test (fake probe) and an infrastructure test (real synthesized IAM policy, asserting exactly one `sts:AssumeRole` grant in the whole stack) pass.
- [x] Validation returns a per-check report; every failure mode in the taxonomy table produces its specific guidance — all nine checks and every documented failure branch are unit-tested; not yet verified against a real broken account.
- [x] Multiple AWS accounts can be connected to one workspace and assigned to different projects/environments; an environment shows its account and region.
- [x] No credential or External ID appears in any log, API response, or stored record beyond the External ID's own encrypted-at-rest row — enforced by `packages/observability`'s redaction, contract-schema shape, and dedicated tests.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green; `pnpm infra:synth` green for both `dev` and `prod`.
- [x] `pnpm infra:diff:dev`/`infra:diff:prod` reviewed and `pnpm infra:deploy:dev`/`infra:deploy:prod` run against both stages (ADR 005 — never automated) — all changes reviewed before deploying; every stack in both stages is `UPDATE_COMPLETE`/`CREATE_COMPLETE`, including the new `connections-service-{dev,prod}` stack.
- [x] End-to-end verified against a real second AWS account — confirmed manually by the user against the deployed environment.
