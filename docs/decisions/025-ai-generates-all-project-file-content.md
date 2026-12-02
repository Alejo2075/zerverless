# ADR 025: AI Generates All Project File Content, Replacing Deterministic Templates

## Status

Accepted

## Context

Phase 6 ("Create") originally shipped with `packages/blueprints/src/compose.ts`: a pure, deterministic set of TypeScript template-literal functions that rendered a generated project's CDK stack, Lambda handlers, tests, and README directly from the agreed `ApplicationSpec`. This was a deliberate MVP choice (the Phase 6 plan's decision D5) — fast, cheap, and independently unit-testable — but it meant Lambda handlers were always generic stubs (`"${name} is not implemented yet."`), never the user's actual requested business logic.

After the first real end-to-end test in a fresh dev AWS account, this was explicitly revisited: the product's value is an AI-generated application, not a scaffold the user still has to write themselves. The decision was made to have the AI write every generated file's real content — CDK infrastructure and Lambda business logic alike — rather than substituting values into fixed templates.

## Decision

`packages/blueprints`' five template render functions (`renderCdkApp`, `renderCdkStack`, `renderLambdaHandler`, `renderLambdaTest`, `renderReadme`) are no longer the code generator. `compose()` (the function that turned an `ApplicationSpec` into a `ComposedFile[]`) is deleted. In its place:

- **`packages/blueprints/src/reference.ts`** (`buildReferenceSnippets()`) drives the same template functions against one small, fixed sample spec, producing 1-2 representative example outputs. These are embedded as few-shot context in the new AI prompts below — "this is the shape and convention to follow," never literal output to copy.
- **`PlanProjectFiles`** (`services/generation/src/workflow/plan-project-files.ts`) — a Bedrock tool-use call (the *planning* model, ADR 021) that, given the agreed spec and the reference snippets, decides the full list of files a real project needs and each file's purpose. It does not write content.
- **`GenerateFileContents`** — a Step Functions Map state, one branch per planned file. Each branch (`services/generation/src/workflow/generate-file-content.ts`) is its own Bedrock tool-use call (the *codegen* model) that writes that one file's complete, real content — no placeholders, no stubs — given the spec, the full file plan (for cross-file import/naming coherence), and the same reference snippets. This mirrors `discovery-service-stack.ts`'s `CollectResources` Map pattern (ADR 018): a single file's Bedrock call failing is caught *inside* `generate-file-content.ts` and turned into a per-file error result, not a Step Functions `Catch` — one bad file never fails the whole generation.
- File content still never crosses Step Functions state (ADR 024 unchanged) — each Map branch uploads its own file straight to S3 and returns only `{path, sizeBytes}` (or `{path, sizeBytes: 0, error}` on failure).

`GenerationWorkflow`'s shape becomes: `PlanProjectFiles → GenerateFileContents (Map) → ValidateGeneratedProject → StoreGeneratedProject` (validation itself is ADR 026's concern).

## Consequences

### Positive

- Generated Lambda handlers implement the user's actual requested behavior, not a generic stub — the core promise of "Create."
- The per-file Map fan-out means a generation with 20 files and one bad file still produces 19 good ones plus a clear error for the 20th, rather than an opaque all-or-nothing failure.
- Reuses `converseWithTool` and the Map-state pattern verbatim from existing, already-proven code (ADR 021, ADR 018) — no new Bedrock primitive, no new Step Functions pattern this codebase hasn't already exercised.

### Negative

- Meaningfully more Bedrock calls per generation (one planning call plus one codegen call per file, versus zero before) — real cost and latency, which is exactly why ADR 021's model tiering exists (a cheaper codegen model absorbs most of this volume).
- AI-authored code is far less predictable than substituted templates — this directly motivated ADR 026 (real `npm install`/`tsc`/`cdk synth` validation replacing ADR 023's structural-only checks).
- `packages/blueprints` no longer independently guarantees "every generated project has at least a valid skeleton" the way a deterministic generator did — that guarantee now depends on the model consistently including `package.json`/`tsconfig.json`/`cdk.json` and the required entry points, which the planning prompt explicitly instructs but cannot mechanically enforce the way a fixed template list could.

## Follow-up

- If the planning model repeatedly omits required scaffolding files (`package.json`, `cdk.json`, etc.) in practice, consider re-introducing a small deterministic "always include these" injection step before/alongside `PlanProjectFiles` rather than relying entirely on prompt instructions.
- `packages/blueprints`' template functions remain independently unit-tested (`reference.test.ts`) purely as reference-snippet generators — if they drift from what real generated projects should look like, update them; they no longer need to stay "generation-correct" in the stricter sense `compose()` once required.
