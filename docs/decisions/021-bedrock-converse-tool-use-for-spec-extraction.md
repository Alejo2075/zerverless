# ADR 021: Bedrock Converse API with Tool-Use for Structured Application Spec Extraction

## Status

Accepted

## Context

Phase 6 (Create) needs a chat interface where a user describes an application in free-form conversation and the AI both replies conversationally and maintains a structured, machine-readable design (`ApplicationSpec`: summary, features, resources, relationships, estimated cost/usage, open questions, readiness) that the UI renders live and that later becomes the input to code generation (`packages/blueprints`).

Two API shapes were available from `@aws-sdk/client-bedrock-runtime`:

- `ConverseStream` — token-by-token streaming, the natural fit for a "typing" chat UI.
- `Converse` — one complete response per call.

The user's requirements were explicitly scoped down before this phase started (see the four confirmed narrowing decisions in the Phase 6 plan): no token streaming, one complete AI response per turn, with a loading indicator instead. That removes the API-shape question — `Converse` is sufficient and simpler.

The harder question was how to get a structured `ApplicationSpec` out of a conversational model without a second parsing step (e.g. asking the model to also emit JSON in its prose reply and regex-extracting it, which is brittle and mixes concerns in the reply text).

## Decision

Use Bedrock's `Converse` API (non-streaming) with `toolConfig` tool-use: the chat handler (`send-generation-message.ts`) registers a single `propose_application_spec` tool matching `ApplicationSpec`'s shape, and instructs the model via the system prompt to call it on every turn once it has enough information — even partially — so the tool call's arguments become the structured spec directly, with no secondary parsing.

- `ready: boolean` is a field the model sets itself (open questions resolved, buildable within the TypeScript/CDK + supported-resource-kind constraints); the UI's "Create everything" button is mechanically `disabled={!spec.ready}`, not string-sniffed from the model's prose.
- The system prompt restricts the model to the same supported-resource list Discovery already collects (Lambda, API Gateway, DynamoDB, SQS, EventBridge, S3, Step Functions, SNS, CloudWatch, Cognito) and instructs it to reject or redesign requests outside that list, explaining why in its conversational reply.
- The model ID is stage-configured (`StageConfig.bedrockModelId`, `infrastructure/config/stage.ts`), not hardcoded, since Bedrock model availability and versioning differ per account/region and the model must be manually enabled in the target account's Bedrock console (a one-time operational step CDK cannot perform).
- `packages/aws/src/bedrock.ts`'s `converseWithTool<TStructured>()` is a thin, generically-typed wrapper — it does not know about `ApplicationSpec` specifically, so future callers with different tool schemas can reuse it without modification.

## Consequences

### Positive

- No secondary JSON-parsing/regex step on the model's reply — the tool-use arguments are already a typed, schema-validated structure.
- The live "architecture so far" panel can update every turn, not just once at the end, because the model is instructed to call the tool as soon as it has partial information.
- `ready` being a model-set boolean (rather than the client inferring "enough info") keeps the readiness gate simple and centralizes that judgment where the context (the full conversation) actually lives.

### Negative

- One complete round-trip per turn (no streaming) means the user sees a loading spinner for the full Bedrock latency, not incremental text — an explicitly accepted trade-off per the scoping decision, not an oversight.
- The model isn't forced to call the tool every turn (Bedrock tool-use is advisory, not mandatory per-call); a turn where the model replies only in prose without calling `propose_application_spec` leaves `currentSpec` unchanged from the prior turn. This is treated as acceptable (the conversation simply continues) rather than retried or error-handled, since the system prompt already asks for a call whenever the model has enough new information.

## Follow-up

- If a later phase reintroduces streaming (e.g. Phase 8/9 wanting token-by-token generation feedback), `ConverseStream` also supports tool-use and can replace `Converse` in the same handler without changing the `ApplicationSpec` contract.
