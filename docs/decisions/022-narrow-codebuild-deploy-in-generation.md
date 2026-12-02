# ADR 022: Phase 6 Deploy Is a Narrow CodeBuild Trigger Inside `services/generation`, Not the Full Change Plan Lifecycle

## Status

Superseded by ADR 027 (the deploy trigger, runner, and `GenerationDeployment`'s role are now `services/deployment`'s Change Plan lifecycle) — kept for historical record.

Note (ADR 036): the billing gate this ADR deferred will not be built — there is no billing in the self-hosted engine.

## Context

The user's Phase 6 requirements include a "Deploy" button that deploys the generated project to the user's connected AWS account and shows deployment output values afterward. Read literally against `docs/architecture.md` and `docs/product.md`, "deploy" is the domain of `services/deployment` (Phase 7): the full Change Plan lifecycle — AI-authored change proposal, explicit human review and approval (ADR 005), CodeBuild-run deployment (ADR 006), rollback support, and a persistent `Deployment` entity with its own history and audit trail.

`services/deployment` does not exist yet — it is Phase 7's Build item, still unstarted per `docs/roadmap.md`. Building the full Change Plan lifecycle now, inside Phase 6, would mean building ahead of the roadmap's own phase ordering (`Connect → Discover → Create → Deploy`), which `CLAUDE.md` explicitly warns against — the same situation ADR 019 resolved for Phase 5's drift detection by narrowing scope rather than building ahead.

This was confirmed with the user as one of four explicit narrowing decisions before implementation started: Deploy in Phase 6 triggers a real CodeBuild run for the newly generated app only, not the full Change Plan review/approval state machine.

## Decision

`services/generation` owns a narrow, self-contained deploy trigger, deliberately distinct from Phase 7's future `Deployment` entity:

- **Entity naming**: the domain type is `GenerationDeployment` (`packages/domain/src/generation.ts`), never `Deployment` — reserving that name for Phase 7's richer entity and avoiding any future collision or migration when `services/deployment` lands.
- **No Step Functions for deploy** — CodeBuild's own build lifecycle already is the state machine (phases: `starting → assuming-role → installing → synthesizing → deploying → capturing-outputs → succeeded|failed`). `POST .../deploy` starts a `StartBuildCommand` directly; there is no separate orchestration layer.
- **Runner location deviates from ADR 006.** ADR 006 states the deployment runner's buildspec lives in `services/deployment/runner/`. Because `services/deployment` doesn't exist yet, Phase 6's buildspec and its three reporting scripts (`report-status.sh`, `assume-deploy-role.sh`, `capture-outputs.sh`) live in `services/generation/runner/` instead. **This is explicitly temporary**: when Phase 7 builds the real `services/deployment`, its runner supersedes this one, and `services/generation/runner/` should be retired in favor of the canonical location ADR 006 already specifies. This ADR does not amend ADR 006's stated location — it documents a scoped, temporary deviation from it.
- **Reporting writes directly to DynamoDB**, not via an HTTP callback. The buildspec's scripts use the CodeBuild role's own SDK credentials (scoped `dynamodb:UpdateItem` on the `GENERATIONDEPLOYMENT` key pattern) to update `GenerationDeployment.status`/`outputs`/`error` as the build progresses. This avoids standing up a new authenticated callback endpoint for a single, temporary consumer.
- **Human approval is the button click itself** (ADR 005) — nothing auto-deploys; `--require-approval never` at the CDK-CLI level inside the buildspec is safe specifically because the approval already happened server-side, at `POST .../deploy`, gated by `isDeployable(connection)` re-checked server-side (never trusted from the UI alone).
- **Cost/usage is informational only.** The AI-estimated `estimatedAwsCostImpact`/`estimatedUsage` fields on `ApplicationSpec` are surfaced as plain text in the UI before generation and deploy; there is no real authorization gate against them, since `services/billing` (Phase 9) doesn't exist yet. This was the second of the four confirmed narrowing decisions and is recorded here since it has no other natural home.

## Consequences

### Positive

- Phase 6 ships a real, working deploy (an actual CodeBuild run against the customer's account, real CloudFormation outputs) without building any part of Phase 7 early.
- No premature commitment to Phase 7's eventual Change Plan schema — `GenerationDeployment` can stay minimal and be discarded or migrated later without dragging along assumptions baked in now.
- Reusing the existing cross-account role-assumption convention (ADR 004/014 — `ZerverlessDeploymentRole-*`, `zerverless-deploy-<stage>-*` principal prefix) means no new trust-policy surface on the customer template.

### Negative

- Two deploy code paths will exist side by side once Phase 7 lands (`services/generation`'s narrow trigger and `services/deployment`'s full lifecycle) until the former is retired — a deliberate, tracked debt, not an oversight.
- No rollback, no deployment history beyond the single `GenerationDeployment` record, no review/approval UI beyond the button click — acceptable for Phase 6's scope (a freshly generated project with nothing yet running in production) but not acceptable as a permanent deployment story.
- Cost/usage being informational-only means a user can deploy something the AI flagged as expensive with no system-level stop — acceptable given `services/billing` doesn't exist yet, but a real gap until Phase 9.

## Follow-up

- When Phase 7 builds `services/deployment`, migrate the runner to `services/deployment/runner/` per ADR 006's original location, retire `services/generation/runner/`, and decide whether `GenerationDeployment` records are backfilled into the new `Deployment` entity or left as historical, Phase-6-only records.
- Phase 9 (`services/billing`) should revisit whether `estimatedAwsCostImpact` needs to become an enforced authorization gate rather than informational text.
