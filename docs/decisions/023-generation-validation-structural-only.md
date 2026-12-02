# ADR 023: Generation-Time Validation Is Structural Only; Real Synthesis Is Proven at Deploy Time

## Status

Superseded by [ADR 026](./026-real-codebuild-validation-supersedes-structural-checks.md) — once code generation moved from deterministic templates to AI-authored content (ADR 025), the premise below (templates are reliable enough that structural checks suffice) no longer held. Kept as a historical record of why the original, narrower scope was chosen.

## Context

`GenerationWorkflow` (the Step Functions state machine that turns an agreed `ApplicationSpec` into real project files) includes a `ValidateGeneratedProject` step before the project is marked `ready`. The natural reading of "validate a generated CDK project" is to actually run it: `npm install`/`pnpm install` the generated `package.json`, then `cdk synth` the generated app, to prove it's real, buildable infrastructure-as-code before showing it to the user.

Running a full install-and-synth cycle inside a Step Functions task Lambda is impractical:

- Lambda's writable filesystem (`/tmp`, capped and ephemeral) and execution time limits are a poor fit for `npm install`'s network calls and package extraction, which can easily exceed what's comfortable inside a single invocation, especially under cold-start conditions.
- CDK's CLI and its `constructs`/`aws-cdk-lib` dependency tree are large; bundling them into the validation Lambda (or invoking a subprocess that itself needs its own `node_modules`) adds significant deployment package size and cold-start cost for a check that runs on every generation.
- The deploy flow (ADR 022) already runs `cdk synth` for real, inside CodeBuild, immediately before `cdk deploy` — a full build environment purpose-built for exactly this kind of work (no Lambda constraints, disposable compute, already paying for a real `npm install`).

## Decision

`ValidateGeneratedProject` performs **structural, static checks only** — no `npm install`, no `cdk synth`, no execution of generated code:

- Every file path is checked against unsafe patterns (path traversal, absolute paths escaping the project root).
- No file is empty.
- Required entry points exist (`bin/app.ts`, `src/stacks/app-stack.ts`) per `packages/blueprints`' own output contract.

The result (`GenerationValidationResult`: `cdkSynthPassed`, `typeCheckPassed`, `testsPassed`, `messages[]`) is intentionally shaped to *look like* real synth/typecheck/test results, but at generation time these booleans reflect only the structural checks above — they are not yet proof the project actually compiles or synthesizes. **Real synthesis validation happens at deploy time**: the deploy buildspec (`services/generation/runner/buildspec.yml`) runs `pnpm install` then `cdk synth` before `cdk deploy`, and a synth failure there fails the `GenerationDeployment` with the real CDK error surfaced through `GenerationDeployment.error`.

## Consequences

### Positive

- `ValidateGeneratedProject` stays fast, cheap, and reliable inside a standard Lambda — no custom build-environment Lambda, no risk of `/tmp` exhaustion or install timeouts blocking every generation.
- The one place that actually proves a generated project is real, working CDK — the deploy buildspec — is also the one place that already has to run `cdk synth` regardless (immediately before `cdk deploy`), so this decision adds no duplicate work.
- Generation stays fast enough that the UI's polling loop (`refetchInterval` while `status === "generating"`) resolves in a reasonable time even for larger specs.

### Negative

- A structurally valid but semantically broken project (e.g. a Lambda handler that references a resource the CDK stack never actually creates, or a TypeScript type error `packages/blueprints`' templates didn't anticipate) can pass generation and only surface as a failure once the user clicks Deploy — later in the flow than ideal, and after the user has already reviewed a preview that looked complete.
- The `GenerationValidationResult` field names (`cdkSynthPassed` etc.) intentionally mirror real synth/typecheck/test results even though generation-time values don't fully earn that framing; anyone reading `GeneratedProject.validation` without this ADR's context could reasonably assume a generation-time `cdkSynthPassed: true` means the project is deploy-ready, when it only means it passed structural checks.

## Follow-up

- If generation-time false positives (structurally valid, semantically broken projects) turn out to be common in practice, consider a lighter-weight real check — e.g. a `tsc --noEmit`-only pass, without a full CDK synth — as a middle ground, without necessarily moving to a full install-and-synth Lambda.
- `packages/blueprints`' own unit tests (`compose.test.ts`) are the primary defense against `packages/blueprints` itself producing broken templates — this ADR's structural-only choice at the workflow level does not reduce the importance of keeping that test coverage strong.
