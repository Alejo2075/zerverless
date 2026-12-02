# ADR 026: Generation-Time Validation Runs Real npm install / tsc / cdk synth via CodeBuild, Superseding ADR 023

## Status

Accepted — supersedes [ADR 023](./023-generation-validation-structural-only.md).

## Context

ADR 023 deliberately scoped generation-time validation to structural checks only (no `npm install`, no `cdk synth`), on the premise that `packages/blueprints`' deterministic templates were "presumed reliable enough" that structural checks (safe paths, non-empty files, required entry points) were sufficient — real synthesis was proven later, the first time the project was deployed.

ADR 025 removed that premise: code content is now written by an LLM per file, not substituted into fixed templates. AI-authored code is materially more likely to be subtly broken — a bad import, a type error, a CDK construct that doesn't actually compose the way the model intended — than deterministic template substitution ever was. Continuing to mark a project "ready" based on structural checks alone would routinely show the user a project that looks complete but doesn't actually build, discovered only if and when they click Deploy.

## Decision

`ValidateGeneratedProject` now runs the same real checks a deploy would, before a `GeneratedProject` is ever marked `ready`:

- A **native Step Functions `.sync` CodeBuild task** (`tasks.CodeBuildStartBuild` with `IntegrationPattern.RUN_JOB`, `generation-service-stack.ts`) runs a dedicated `GenerationValidateProject` CodeBuild project against a validation-only buildspec (`services/generation/runner/buildspec-validate.yml`): sync the generated files from S3, `npm install`, then `npx tsc --noEmit` and `npx cdk synth` (`report-validation.sh`). Step Functions itself blocks on the build's completion — no hand-rolled Lambda polling loop.
- This is a **separate CodeBuild project and IAM role** (`GenerationValidateRole`) from `GenerationDeployProject`/`GenerationDeployRole` (ADR 022): it never assumes a customer's deploy role and never runs `cdk deploy`. Validation and deployment stay two distinct blast radii even though they now share the same underlying checks.
- `report-validation.sh` always exits `0` — a failed typecheck or synth is *data* for the user, not a CodeBuild build failure. It writes `validation-result.json` (the same `GenerationValidationResult` shape ADR 023 defined: `cdkSynthPassed`, `typeCheckPassed`, `testsPassed`, `messages`) straight to the generated project's own S3 prefix. Only a genuinely unrecoverable failure (couldn't even `npm install`) fails the CodeBuild build itself, which the workflow's existing `Catch` routes to `MarkGenerationFailed`.
- The reworked `validate-generated-project.ts` Lambda runs *after* that CodeBuild task, reads `validation-result.json` back from S3, folds in any per-file generation failures from ADR 025's Map state (a file that failed to generate is also a real problem, not silently dropped), and reshapes the workflow's file-result array into the `GeneratedProject.files` manifest `StoreGeneratedProject` expects. `StoreGeneratedProject` itself is unchanged — it still derives `status: ready | failed` from `validation.typeCheckPassed`, now backed by a real result instead of a structural proxy.

Since the planning prompt (ADR 025) now explicitly requires `package.json`/`tsconfig.json`/`cdk.json` to exist, generated projects should genuinely install and synthesize the same way a human-authored one would.

## Consequences

### Positive

- A `GeneratedProject` marked `ready` now means what it claims: it actually installed, typechecked, and synthesized — not just "had the right file paths." Deploy-time surprises should become rare rather than routine.
- Reuses `GenerationDeployProject`'s proven CodeBuild/buildspec pattern (ADR 006/022) rather than inventing new synthesis infrastructure — same execution model, same asset-bundling approach for the runner scripts, a second buildspec file in the same runner directory.
- The native `.sync` Step Functions integration needs no additional Lambda code to poll for completion — AWS's own service integration handles the wait.

### Negative

- Generation now takes materially longer end-to-end (a full `npm install` + `cdk synth` inside CodeBuild, on top of the AI file-generation Map state) — the UI's "generating" state needs to reflect a longer, multi-phase wait (file generation, then validation), not the near-instant structural check ADR 023 allowed.
- Real CodeBuild minutes are spent on every generation, not just every deploy — a real cost increase, proportional to how often users generate (versus deploy) projects.
- `GenerationValidationResult`'s field names (`cdkSynthPassed` etc.) no longer need the "intentionally shaped to look like real results but aren't" caveat ADR 023 called out — but the messages themselves are now raw `tsc`/`cdk synth` stderr output, which may be noisy or hard for a non-technical user to act on without further summarization (out of scope for this ADR).

## Follow-up

- If `messages` (raw compiler/CDK output) proves too technical for end users, consider a follow-up that summarizes validation failures via a Bedrock call before showing them in the UI — not decided here.
- If generation volume grows enough that per-generation CodeBuild minutes become a real cost driver, revisit whether a lighter first-pass check (e.g. `tsc --noEmit` alone, skipping `cdk synth`, with full synth only at deploy time) is a better cost/confidence tradeoff — deferred until real usage data exists.
