# ADR 027: `Deployment` and `ChangePlan` Generalize `GenerationDeployment`; the Runner Migrates to `services/deployment/runner/`

## Status

Accepted

## Context

ADR 022 built a deliberately narrow deploy trigger inside `services/generation` for Phase 6 (Create), naming its entity `GenerationDeployment` specifically so the name `Deployment` stayed free for Phase 7's real Change Plan lifecycle. That ADR's own follow-up section asked two open questions: whether `services/deployment`'s runner migration should backfill historical `GenerationDeployment` records, and whether Create's deploy button should be rewired once the real lifecycle exists.

Phase 7 (Deploy) is now being built together with Phase 8/9 (Operate/Optimize), because Optimize's entire premise — detect, recommend, **generate the required changes**, wait for review/approval — has nowhere to hand off a generated correction without a real Change Plan lifecycle existing. Building Operate/Optimize without Deploy would mean either stubbing Optimize's corrections as dead-end "export only" artifacts, or building a second narrow deploy trigger the way ADR 022 did — repeating the debt ADR 022 already flagged as temporary.

The user also set an explicit, non-negotiable requirement while reviewing the combined plan: there must be exactly one path into a customer's AWS account that ever changes anything, and Create, Operate, and Optimize must all be *producers* of Change Plans, never independent deployers.

## Decision

`packages/domain/src/change-plan.ts` and `packages/domain/src/deployment.ts` implement the real `ChangePlan`/`Deployment` entities described in `docs/product.md`/`docs/architecture.md`, owned by the new `services/deployment`. Specifically:

- **`ChangePlan`** carries the full field set from `docs/product.md`'s Change Plan section (code/CDK/configuration/IAM changes, diff, validation, cost/usage impact, deployment/verification/rollback steps) plus `origin: "generation" | "insights-operate" | "insights-optimize"` and `originId`, so one entity serves every producer. States follow `docs/architecture.md`'s lifecycle exactly: `draft → validating → ready-for-review → approved → deploying → verifying → completed`, with `rejected`/`failed`/`cancelled` as terminal branches.
- **`Deployment`** is the entity name `generation.ts`'s own doc comment reserved for this. It only ever gets created from an **approved** `ChangePlan` — there is no other entry point.
- **Runner migration**: `services/generation/runner/{buildspec.yml, assume-deploy-role.sh, report-status.sh, capture-outputs.sh}` move to `services/deployment/runner/`, generalized from the `GENERATIONDEPLOYMENT` DynamoDB key pattern to `DEPLOYMENT`/`CHANGEPLAN`. `services/generation/runner/{buildspec-validate.yml, report-validation.sh}` stay in place — Create's own `GenerationWorkflow` still runs its own file-generation-time validation, independent of Deploy's separate re-validation before human review. `services/deployment/runner/` gets its own copy of the validate buildspec/script for that re-validation step.
- **`GenerationDeployRole`/`GenerationDeployProject` are removed** from `generation-service-stack.ts`; `services/deployment`'s `DeploymentDeployRole`/`DeploymentDeployProject` are the only construct anywhere in the app that assumes `ZerverlessDeploymentRole-*` or gets a `codebuild:StartBuild` grant on a deploy project. `services/generation` keeps `GenerationValidateRole`/`GenerationValidateProject` — validation-only, no customer-role assumption, unchanged from ADR 022.
- **Create's "Deploy" button is rewired**: `POST .../generated-projects/{id}/deploy` is retired; the UI now calls `services/deployment`'s `POST .../generated-projects/{id}/change-plan`, which reads the `GeneratedProject` directly (a cross-service read, same pattern already used for `AwsConnection`), creates a `draft` `ChangePlan`, and starts its validation workflow. The click is still the ADR 005 approval record for *starting the review* — the actual deploy still requires the separate, explicit "Approve" action on the Change Plan review screen, which is a strengthening of the approval gate, not a weakening of it.
- **No backfill of historical `GenerationDeployment` records** — they stay as historical, Phase-6-only rows, closing ADR 022's first open question. `GenerationDeployment`'s domain type and its DynamoDB entity type are left in place, unused by any active code path, purely as a historical record.
- **Optimize's handoff never bypasses this.** `services/insights`' Lambda roles never get `sts:AssumeRole` on `ZerverlessDeploymentRole-*` or a `codebuild:StartBuild` grant — see ADR 034 for the EventBridge-based handoff mechanism itself. This ADR is what makes that restriction meaningful: there is exactly one CodeBuild deploy project in the entire app, owned by `services/deployment`.

## Consequences

### Positive

- Every account-changing action in the product — Create, Operate, Optimize — funnels through one reviewable, auditable lifecycle with one deploy execution path, one CodeBuild deploy role, one place ADR 005's manual-approval gate is enforced.
- Resolves both of ADR 022's open follow-up questions explicitly, rather than leaving them to drift.
- `services/generation`'s own validation step (file-generation-time) and `services/deployment`'s validation step (pre-review) stay cleanly separated — each with its own CodeBuild project and role — rather than conflating "did the AI write valid files" with "is this specific plan safe to review."

### Negative

- Two `ChangePlanValidationResult`-shaped validation checks now run for a Create-originated deploy (once inside `GenerationWorkflow`, once inside `ChangePlanValidationWorkflow`) — a deliberate redundancy for correctness (the plan being reviewed is the source of truth, not an assumption that nothing changed since generation), at the cost of a few extra minutes and CodeBuild spend per Create deploy.
- `GenerationDeployment`'s domain type is now dead code outside historical data — acceptable per the "no backfill" decision, but should be deleted outright in a future cleanup pass once historical access is no longer needed.

## Follow-up

- Revisit whether `GenerationDeployment`'s type and DynamoDB rows can be deleted entirely once no UI or support workflow needs to read Phase-6-era deploy history.
- `services/deployment`'s approval-permission model is specified separately — see ADR 028.

## Amendment 1 (2026-12-02): closing the deployment lifecycle

- **Completion.** An EventBridge rule on the default bus forwards the deploy project's final "CodeBuild Build State Change" event to `complete-deployment.ts`. It resolves the outcome from the build status plus the status the runner reported (`resolveDeploymentOutcome` in `packages/domain`), marks the Deployment `succeeded` or `failed` with recovery guidance, and moves the Change Plan `deploying → verifying → completed` or to `failed`. The build carries `ZERVERLESS_WORKSPACE_ID` and `ZERVERLESS_DEPLOYMENT_ID` so the event identifies its records.
- **Verification.** After `cdk deploy`, the runner checks every stack in the cloud assembly with `cloudformation:DescribeStacks` (already granted to the deploy role) and records `verificationStatus`; a stack not in `CREATE_COMPLETE`/`UPDATE_COMPLETE`/`IMPORT_COMPLETE` fails the deployment. The runner also logs `cdk diff` before deploying.
- **Credential isolation fix.** `assume-deploy-role.sh` now writes the connected account's credentials to a named profile (`deploy-target`) used only by the CDK and verification commands. Previously they were exported into the shell, so the runner's own DynamoDB status writes would have run as the customer role and failed.
- **Approval gate.** A Change Plan whose validation failed (typecheck, tests, or synth) cannot be approved. Validation now actually runs the generated project's tests; `testsPassed` previously mirrored the typecheck result.
- **Redeploy and history.** `POST …/change-plans/{id}/redeploy` redeploys a completed plan's artifacts (same role rules as approval; the plan stays `completed`; the Deployment has `trigger: "redeploy"`). `GET …/deployments` lists history. Only one non-terminal deployment may run per project environment.

## Amendment 2 (2026-12-03): isolating validation builds

Validation builds run AI-generated code (`npm install`, tests, `cdk synth`), which a workspace member — or text in customer telemetry, through prompt injection — can influence. Previously their roles had read/write access to the whole artifacts bucket, so one workspace's validation could rewrite another workspace's approved Change Plan files before deployment.

- Both validate roles (generation and deployment) are now **read-only** on artifacts and may only `PutObject` under `validation-results/`.
- Each workflow execution generates a random key (`validation-results/<uuid>.json`, Step Functions `States.UUID()`) and passes it to the build and to the Lambda that reads the report, so a build cannot forge another execution's result.
- Generated and corrected file paths must be plain relative paths (`isSafeProjectPath` in `packages/domain`); the download zip re-checks them.

Known remaining limitation: the deploy runner role can still read every workspace's artifacts and update any Deployment record, because CodeBuild roles cannot be scoped per build. It only ever runs approved code; per-build scoping (for example presigned URLs for artifacts) is future work.

