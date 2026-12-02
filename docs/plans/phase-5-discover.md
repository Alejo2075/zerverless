# Phase 5 — Discover: Implementation & Design Plan

## Status

**Slices 0–10 built and deployed to `dev`.** Built on `feature/phase-5-discover`. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green at the repo root. `zerverless-discovery-service-dev` (Step Functions workflow + HTTP API) and `zerverless-platform-dev` (architecture UI) both deployed successfully to the dev AWS account, `cdk diff` reviewed before each deploy — additive only, no destructive changes. Not yet deployed to `prod`; not yet manually end-to-end tested against a real connected AWS account (see the testing guide added to this plan's end).

Collector scope note: tags are not fetched per-resource (would add one API call per resource to every collection run) — `WorkloadResource.tags` is currently always `{}`. Documented as a deferred enrichment pass, not a bug. API Gateway → Lambda route relationships and DynamoDB-stream → Lambda relationships are also known partial gaps (see inline comments in `packages/aws/src/discovery/dynamodb.ts` and `services/discovery/src/workflow/compare-state.ts`).

**Deploy account correction (this session):** `infrastructure/package.json`'s `infra:*:dev` scripts were pinned to `AWS_PROFILE=default` in Phase 4, but the local AWS CLI config has since changed — `default` now resolves to the **prod** account , and a new `personal` profile now resolves to the real **dev** account. Confirmed by cross-checking deployed stack names in each account via `aws cloudformation list-stacks`. Fixed by repointing the three `infra:*:dev` scripts to `AWS_PROFILE=personal`. If this happens again, verify with `aws sts get-caller-identity --profile <name>` and `aws cloudformation list-stacks --profile <name> --region us-east-1` before trusting a profile name.

## Goal (from `docs/roadmap.md`)

**Architecture is visible.** Zerverless can discover supported AWS serverless resources, group them into an application, show the main relationships between resources, show each resource's account/region/project/environment, compare Git and AWS state, and identify and explain meaningful drift.

## What already exists (verified against the repo, not just the docs)

- `services/identity` owns `Project`/`Environment`. Every `Environment` already carries `awsConnectionId`/`region`/`status` (set to `"configured"` once Phase 4's connection assignment runs) — Discover reads this, it doesn't add fields to it.
- `services/connections` owns `AwsConnection` with a validated `readRoleArn` — that role is what Discover assumes. `packages/aws/src/sts.ts` already has `assumeCustomerRole`/`AssumeRoleError` built for exactly this (Phase 4 built it for connection validation; Discover is the second consumer).
- `packages/aws/src/keys.ts` has the ADR 010 key-builder pattern (`<entity>PartitionKey`/`<entity>Key`/GSI1 helpers) that this phase's new entities follow.
- Shared packages reusable as-is: `domain`, `contracts`, `validation`, `config`, `observability`, `aws`, `auth`, `testing`, `sdk`.
- Infra stacks reusable as-is: `Foundation`, `Data` (shared table + `GSI1`), `Api`, `Events` (EventBridge bus), `Identity`/`IdentityService`, `ConnectionsService`.
- Nothing exists yet for: `services/discovery`, `packages/workload-model`, any Step Functions state machine, any discovery UI in `apps/platform`.

## Non-negotiables this phase must respect

- ADR 007/008: `services/discovery` is a new, seventh-so-far... third of seven backend services, with its own DynamoDB write-key prefix (ADR 010) — it never writes into `identity`'s or `connections`' key space.
- ADR 004: discovery only ever uses the **read** role (`AwsConnection.readRoleArn`), never the deployment role. This is worth stating explicitly because it's the kind of mistake that's invisible until an incident.
- `docs/architecture.md` → "Long-running actions... should not execute inside synchronous API requests" and the Discovery Architecture section's fixed sequence (`Request Discovery → Assume Read Role → Collect Supported Resources → Normalize Resources → Build Relationships → Associate Project and Environment → Compare Desired and Deployed State → Store Workload Model → Produce Findings`) — this phase implements that sequence as a Step Functions state machine, not a Lambda doing all of it inline.
- Initial supported services are fixed by `docs/architecture.md`: Lambda, API Gateway, DynamoDB, SQS, EventBridge, CloudWatch, Step Functions, SNS, S3, Cognito. Don't add others without updating that doc first.

---

## Design decisions

Three decisions here are hard to reverse or cross package/service boundaries and warrant an ADR before code (`docs/development.md` → Architecture Decisions). Numbering continues from the last accepted ADR (016), so these are **017–019**.

### D1 — Collector isolation and the normalized resource model → **ADR 017**

**Recommendation:** one collector module per AWS service under `packages/aws/src/discovery/<service>.ts` (e.g. `lambda.ts`, `dynamodb.ts`), each exporting a `collect(session): Promise<RawServiceResources>` with zero knowledge of any other service. A separate `packages/workload-model` owns the *normalized* shape (`WorkloadResource`, `ResourceRelationship`, `WorkloadModel`) and the mapping functions `<service>ToWorkloadResources(raw): WorkloadResource[]` that turn each collector's raw SDK output into the shared model. `services/discovery`'s orchestration step calls collectors, then mappers, then a relationship-builder that only operates on already-normalized resources (e.g. "this Lambda's event source is this SQS queue" inferred from ARNs already present on both sides, not from raw SDK responses).

Why an ADR: this is the seam the roadmap explicitly calls out ("Discovery collectors should be isolated by service so support can expand without changing the complete system"), it's shared by every future collector (Phase 9's Optimize checks read the same `WorkloadModel`), and getting the boundary wrong (e.g. relationship-building reading raw AWS responses) is expensive to unwind once ten collectors exist.

### D2 — Async orchestration: Step Functions + EventBridge, not a queue chain → **ADR 018**

**Recommendation:** a single Standard Step Functions state machine (`DiscoveryWorkflow`) with one state per architecture-doc phase (`AssumeReadRole → CollectResources (Map state, one branch per supported service, isolated failure per branch) → Normalize → BuildRelationships → CompareState → StoreWorkloadModel → ProduceFindings`). The API's `POST /workspaces/:id/projects/:id/environments/:name/discoveries` handler only starts the execution and returns `202` with a `discoveryId`; it never waits on it. `DiscoveryStarted`/`DiscoveryCompleted` events (already named in `docs/architecture.md`) are emitted from the state machine's entry/terminal states onto the shared bus, not from the API handler.

Why an ADR: `docs/architecture.md` lists discovery as a canonical Step Functions use case (multi-step, minutes-long, needs retries/checkpoints/visible execution state) — this ADR just makes explicit that a single per-service collector failure (e.g. Cognito API throttled) shouldn't fail the whole discovery, which is why collection is a `Map` state with per-branch catch, not a flat sequence.

### D3 — Drift detection scope: deployed-state vs. deployed-state, not deployed-state vs. Git-parsed CDK → **ADR 019**

**Recommendation:** Phase 5 compares **AWS actual state** against **CloudFormation's own template/stack description** (`DescribeStackResources` + the template body already in the customer's stack) — i.e., "did anything drift from what CloudFormation last deployed," using CloudFormation's native `DetectStackDrift` API as the primary signal. It does **not** attempt to parse or execute a customer's CDK/Git repository in this phase; that's Phase 6/7 territory once `services/generation` and `services/deployment` exist and there's a real CDK app Zerverless generated or tracks. "Existing CDK project import" (listed in the roadmap's Build list) is scoped narrowly to: read a stack's template body from CloudFormation and store *that* as desired state, not clone/parse a repository.

Why an ADR: the roadmap's Done criteria say "Git and AWS state can be compared," which reads like it requires Git access — but no service before Phase 6 has any repository connection (GitHub was descoped from Phase 4), so building that in Phase 5 would be building ahead of its dependency. This ADR records the narrower, honest scope and the reason, so it isn't silently reinterpreted later.

---

## Domain additions (`packages/domain`)

- `WorkloadModel` entity: `id`, `workspaceId`, `projectId`, `environmentName`, `resources: WorkloadResource[]`, `relationships: ResourceRelationship[]`, `status` ("discovering" | "ready" | "failed"), `lastDiscoveryId`, `createdAt`, `updatedAt`. Lives in `packages/domain` (the entity/state-machine) but its resource/relationship *shape* is defined in `packages/workload-model` per D1 and referenced by type from `domain`.
- `Discovery` entity: `id`, `workspaceId`, `projectId`, `environmentName`, `status` (Requested → AssumingRole → Collecting → Normalizing → BuildingRelationships → ComparingState → Storing → Completed | Failed), `startedAt`, `completedAt`, `error` (typed failure taxonomy, same spirit as `AssumeRoleError`), `resourceCounts` (per service, for a quick summary without loading the full model).
- `DriftFinding` entity (a narrow finding type, distinct from Phase 8/9's `Finding`): `resourceId`, `driftType` ("modified" | "deleted" | "unmanaged"), `expected`, `actual`, `detectedAt`. Keep it separate from the general `Finding` entity referenced in Phase 8/9 — Discover's drift output is structural (what changed), not evidence-based analysis (why it matters), which is `services/insights`' job.
- `WorkloadResource.associationStatus`: `"associated"` (its account+region matched a tracked `Environment`) | `"unassociated"` (found in the connected account, but no `Environment` claims it). Unassociated resources are still collected, normalized, and stored — never dropped — and surfaced separately in the UI rather than silently ignored.

## `packages/workload-model` (new package)

- `WorkloadResource`: `id` (Zerverless-assigned), `arn`, `service` (one of the ten supported), `type`, `name`, `region`, `accountId`, `tags`, `configuration` (normalized, service-specific subset — never the raw SDK response, per architecture.md).
- `ResourceRelationship`: `fromResourceId`, `toResourceId`, `kind` ("invokes" | "triggers" | "reads" | "writes" | "routes-to" | ...).
- Mapping function signatures only (no AWS SDK dependency in this package — that stays in `packages/aws`): `packages/workload-model` is pure normalization/relationship types + the relationship-inference functions that operate on already-normalized resources.

## `packages/aws` additions

- `src/discovery/<service>.ts` × 10 (Lambda, API Gateway, DynamoDB, SQS, EventBridge, CloudWatch, Step Functions, SNS, S3, Cognito) — each a thin, paginated, read-only SDK wrapper returning that service's raw shape. Reuses `assumeCustomerRole` for the session; every collector takes `AwsCredentials` as input, never touches STS itself.
- `src/keys.ts`: add `workloadModelKey`, `discoveryKey`, `driftFindingKey` builders following the existing `<entity>PartitionKey`/`<entity>Key` pattern, plus the new `DISCOVERY_SERVICE_WRITE_KEY_PATTERNS` export (mirrors `CONNECTIONS_SERVICE_WRITE_KEY_PATTERNS`) for the IAM `dynamodb:LeadingKeys` restriction on `services/discovery`'s Lambda role.

## `services/discovery` (new service, scaffolded like `services/connections`)

```text
services/discovery/
├── src/
│   ├── handlers/       # HTTP: start discovery, get discovery status, get workload model, list drift findings
│   ├── workflow/        # Step Functions task handlers, one per state (assume-role, collect, normalize, relate, compare, store, produce-findings)
│   ├── repositories/     # WorkloadModel/Discovery/DriftFinding DynamoDB access
│   └── validation/       # request schemas (re-exports from packages/contracts)
└── test/
```

- HTTP endpoints (all under the existing shared `HttpApi`, Cognito-authorized, workspace/project/environment-scoped per existing convention):
  - `POST /workspaces/:workspaceId/projects/:projectId/environments/:environmentName/discoveries` — starts a `DiscoveryWorkflow` execution, returns `202` + `discoveryId`.
  - `GET .../discoveries/:discoveryId` — status/progress.
  - `GET .../workload-model` — the current stored model (resources + relationships).
  - `GET .../drift-findings` — current drift findings for the environment.
- Workflow task handlers are small, single-purpose Lambdas invoked as Step Functions tasks — not a monolith handler. The `CollectResources` state is a Step Functions `Map` over the ten services with per-branch `Catch`, so one throttled/unsupported service doesn't fail the whole run (D2).

## `infrastructure` additions

- `infrastructure/src/stacks/discovery-service-stack.ts` (new, follows `connections-service-stack.ts`'s shape): the HTTP Lambdas, the workflow task Lambdas, the `DiscoveryWorkflow` state machine (Standard, per D2), IAM scoped via `DISCOVERY_SERVICE_WRITE_KEY_PATTERNS`, EventBridge rule/permissions for `DiscoveryStarted`/`DiscoveryCompleted`.
- Per the `aws-cdk-ts-infra` skill's conventions already used for `connections-service-stack.ts`: `NodejsFunction` per handler, arm64, explicit `entry`, `LogGroup` with stage-scoped retention/removal policy, `grant*`-based IAM, no wildcard actions.
- `infra:diff:dev`/`infra:deploy:dev` and `:prod` scripts already exist and don't need new per-service variants (same pattern Phase 4 used for `ConnectionsServiceStack`).

## `packages/sdk` additions

- `createDiscoveryClient` in `packages/sdk/src/discovery-client.ts`, sharing `http.ts`'s request/auth/error path with `createIdentityClient`/`createConnectionsClient` (same pattern as Phase 4's Slice 8). Methods: `startDiscovery`, `getDiscovery`, `getWorkloadModel`, `listDriftFindings`.

## `apps/platform` additions

- A new `/workspaces/$workspaceId/projects/$projectId/environments/$environmentName/architecture` route (or similar — final path TBD against existing route conventions in `_authenticated`):
  - No graph visualization — no external graphing library. Cloudscape's `TreeView` is the primary view, grouped by resource type with nested relationships (e.g. API Gateway → routes → Lambda → the queues/tables it touches). A `Table` (all resources, filterable/sortable) is the secondary "inventory" view. Selecting a resource opens its detail (ARN, account, region, normalized configuration) via `KeyValuePairs` in a `SplitPanel` or `Drawer`.
  - "Discover now" action that calls `startDiscovery` and polls `getDiscovery` for status (reuse the polling pattern already used for connection validation in Phase 4, if one exists — check `apps/platform/src/routes/_authenticated/connections/*` before building a new one).
  - Drift findings list, grouped by resource, with expected-vs-actual for each.
  - Resources with no matching `Environment` (account+region) are shown in a separate "Unassociated" section/tab, never dropped (see Domain additions).
- Sidebar/breadcrumb wiring follows the `useAwsAccountsHref`-style pattern already built for connections (Phase 4) — discovery is scoped to a project+environment, not just a workspace, so the href-resolution hook will need the additional path segments.

---

## Build order (slices)

1. ~~**Slice 0 — ADRs.**~~ **Done.** 017/018/019 written and accepted.
2. **Slice 1 — Domain + `packages/workload-model`.** `WorkloadResource`, `ResourceRelationship`, `WorkloadModel`, `Discovery`, `DriftFinding` entities and types. No AWS calls yet — this slice is pure types + state-machine validity rules (e.g. `Discovery` status transitions), fully unit-testable.
3. **Slice 2 — `packages/aws/src/discovery/*` collectors.** One PR per service is reasonable given there are ten; or batch 2–3 at a time. Each collector tested against a mocked SDK client, returning normalized-shape resources via the Slice 1 types.
4. **Slice 3 — Relationship inference.** Build the relationship-builder in `packages/workload-model` against fixture data assembled from Slice 2's collector output shapes — this is the highest-value/highest-risk logic in the phase and deserves isolated test coverage before it's wired into the workflow.
5. **Slice 4 — `services/discovery` repositories + `packages/aws` key builders.** DynamoDB read/write for the three new entities, following `services/connections/src/repositories` conventions.
6. **Slice 5 — Step Functions workflow + task handlers.** Wire Slices 2–4 into the `DiscoveryWorkflow` state machine. Test each task handler in isolation; integration-test the state machine definition (states, catches, retries) with `aws-cdk-lib/assertions`, not a live execution.
7. **Slice 6 — HTTP endpoints on `services/discovery`.** Start/status/get-model/list-drift, workspace/project/environment-scoped like existing `services/connections` endpoints.
8. **Slice 7 — `DiscoveryServiceStack` (infra).** Deploy to `dev`, run a real discovery against a real connected AWS account (the one already connected in Phase 4's manual test), confirm resources/relationships/drift look right before writing any more code on top.
9. **Slice 8 — `packages/sdk` client.**
10. **Slice 9 — `apps/platform` UI.** Graph visualization, discover action + polling, drift findings.
11. **Slice 10 — Verification.** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `cdk diff` review, deploy to `dev`, manual E2E, then `dev` → `prod` following the same pinned-account deploy scripts Phase 4 set up (`infra:deploy:prod`, `build:prod`).

## Definition of Done (from roadmap, made concrete)

- [ ] Zerverless can discover the ten supported AWS serverless resource types in a connected, validated AWS account.
- [ ] Discovered resources are grouped under their project/environment automatically (via the `AwsConnection`/`Environment` already assigned in Phase 4).
- [ ] The platform UI shows the main relationships between resources as a graph.
- [ ] Every resource shown displays its account, region, project, and environment.
- [ ] CloudFormation's own deployed-state (stack template + `DetectStackDrift`) is compared against live AWS state (scope per ADR 019 — not a Git/CDK-repository comparison in this phase).
- [ ] Meaningful drift (modified, deleted, unmanaged resources) is surfaced with expected-vs-actual, not just a boolean "drifted" flag.
- [ ] A single collector failure (e.g. one AWS service call throttled) does not fail the entire discovery run.
- [ ] `services/discovery` only ever uses the read role, never the deployment role.
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green; `cdk diff` reviewed with no unexpected deletions/replacements; deployed and manually verified in both `dev` and `prod`.
- [ ] `docs/roadmap.md`'s Phase 5 row marked ✅.

## Decisions confirmed

- **Architecture visualization**: no graph library. Cloudscape `TreeView` (primary, grouped by resource type/relationship) + `Table` (secondary inventory view) + `KeyValuePairs` in a `SplitPanel`/`Drawer` for resource detail.
- **Discovery trigger model**: manual "Discover now" only in this phase. No scheduled/continuous discovery — that belongs to Phase 8 (Operate)'s "optional continuous monitoring."
- **Unassociated resources**: collected and stored like any other resource, surfaced in a separate "Unassociated" section instead of being dropped.
