# ADR 033: `packages/checks` Structure and Versioning Scheme

## Status

Accepted

## Context

`docs/architecture.md`'s Optimization Engine section: *"Optimization should be implemented as independent checks... Each check should define: Supported resource types, Required data, Detection logic, Evidence, Severity, Impact model, Recommendation, Optional generated correction, Validation rules. Checks should be versioned so results remain explainable after rules evolve."* `docs/roadmap.md` Phase 9 names five initial categories: Cost, Security, Reliability, Performance, Observability.

## Decision

`packages/checks` is a new shared package, structurally: one module per check under `src/checks/`, each exporting a `Check` (`{definition: CheckDefinition, detect(context): Finding[]}`). `CheckDefinition` (`packages/domain/src/check.ts`) is the self-registration shape: `id`, `version`, `category`, `title`, `description`, `supportedResourceTypes`, `requiredData`, `supportsCorrection`.

**Detection is deterministic, rule-based TypeScript, not a Bedrock call.** `detect()` reads `WorkloadResource[]` (from the already-collected `WorkloadModel`) and returns zero or more `Finding`s directly — matching `docs/architecture.md`'s framing of "Detection logic" as a defined property of the check (code), not a prompt. This was a deliberate choice over "ask Bedrock whether this resource has a problem": deterministic checks are cheap (no Bedrock cost per scan), fast, reproducible, and testable with plain unit tests — exactly what `docs/roadmap.md`'s "reliable initial set of optimization checks" calls for. Bedrock's role in Optimize is narrower: `generate-correction.ts` uses it only after a human explicitly asks for a fix, to turn a finding's evidence/recommendation into real file content.

**Initial checks** (one per Phase 9 category, five total): `lambda-over-provisioned-memory` (cost), `lambda-low-memory-cold-start` (performance), `sqs-missing-dead-letter-queue` (reliability), `cloudwatch-log-group-no-retention` (observability), `resource-missing-required-tags` (security — the only security-relevant signal `WorkloadModel`'s current configuration fields support; deeper IAM/policy analysis is out of scope until Discovery collects that data). `packages/checks/src/registry.ts` exports `ALL_CHECKS`, the single source both `run-optimization-scan-core.ts` and `MonitoringWorkflow`'s scan path import — no duplicated check lists.

**Versioning**: every `CheckDefinition.version` is a plain semver-shaped string (`"1.0.0"`), and every `Finding` produced by a check carries `checkId`/`checkVersion` (set via `buildFinding()`). A check's detection logic changing (a bug fix, a threshold tweak, a new signal) means bumping its `version` — existing `Finding`s keep the version that produced them, so a UI or support investigation can always answer "was this flagged by the current logic or an older one" without needing the old code to still exist.

## Consequences

### Positive

- Adding a new check is additive: a new file in `src/checks/`, one line in `registry.ts` — no changes to `services/insights` itself.
- Deterministic checks mean `docs/roadmap.md`'s "done" criteria ("every finding includes evidence, impact, and a recommendation," "recommendations are limited to supported services and patterns") are enforced by TypeScript types, not by hoping an LLM stays on-script.

### Negative

- Five checks is a thin initial set — real coverage (especially security, which `WorkloadModel` today can barely inform) requires either Discovery collecting more configuration detail per resource or Optimize eventually pairing deterministic detection with a live AWS call (e.g. `iam:GetPolicy`) that doesn't exist yet.
- No automated migration path for "re-run all `Finding`s produced by check X at version 1.0.0 now that it's 1.1.0" — a version bump doesn't retroactively update anything; a fresh scan is required to get findings from the new logic.

## Follow-up

- Extend `WorkloadResource.configuration` (via `services/discovery`'s collectors) as new checks need data it doesn't currently carry — per ADR 017's own follow-up note anticipating `packages/checks` as `packages/workload-model`'s second consumer.
- Consider a `packages/checks` test harness that runs every check against a fixture `WorkloadModel` snapshot, to catch a check silently stopping firing when `services/discovery`'s collector output shape changes.
