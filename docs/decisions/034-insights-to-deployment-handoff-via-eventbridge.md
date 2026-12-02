# ADR 034: `services/insights` → `services/deployment` Handoff via EventBridge, Not a Direct Call

## Status

Accepted

## Context

Optimize's `generate-correction.ts` produces a code correction and needs it to become a real `ChangePlan` in `services/deployment`'s lifecycle — but per the plan's Unifying Principle (confirmed explicitly by the user), `services/insights` must never create a `ChangePlan` itself, never assume `ZerverlessDeploymentRole-*`, and never get a CodeBuild grant. Something has to bridge the two services.

No backend service in this codebase calls another service directly over HTTP today — every existing cross-service interaction is either a shared-table read (ADR 007, see also ADR 030) or an EventBridge event (`WorkspaceCreated`, `AwsAccountConnected`, `DiscoveryCompleted`, `GenerationCompleted` — all in `packages/contracts/src/events.ts`, all already wired via `eventBus.grantPutEventsTo`/`Rule` in the respective stacks).

## Decision

`generate-correction.ts` publishes an `OptimizationCorrectionGenerated` event (`packages/contracts/src/events.ts`) on the shared `eventBus` and does nothing else — no direct call, no knowledge of `services/deployment`'s existence beyond the event's schema. `services/deployment`'s `deployment-service-stack.ts` wires an `OptimizationCorrectionGeneratedRule` (`eventPattern: {source: ["zerverless.insights"], detailType: ["OptimizationCorrectionGenerated"]}`) targeting `handle-optimization-correction.ts`, which creates the `ChangePlan` (`origin: "insights-optimize"`), starts its validation workflow, and publishes `ChangePlanCreatedFromFinding` back — the one event `services/insights` subscribes to, solely to let a future handler set `Finding.changePlanId` without `services/deployment` ever needing write access to the `FINDING` key pattern.

Chosen over a direct HTTP call because: it's the only inter-service coupling mechanism already precedented in this codebase, it doesn't require `services/insights` to know `services/deployment`'s internal routes or auth scheme, and it keeps the IAM boundary simple — `services/insights`' Lambda roles need `events:PutEvents` on the shared bus (already a common grant) and nothing else deployment-related.

## Consequences

### Positive

- The Unifying Principle is enforced by construction, not convention: there is no code path, IAM permission, or API route by which `services/insights` could create a `ChangePlan` or start a deploy directly — the EventBridge event is the *only* mechanism, and it's a one-way publish with no deploy capability attached.
- First explicit precedent for backend-service-to-service coupling via events (as opposed to shared-table reads) — future services needing similar handoffs (e.g. a future `services/billing` reacting to usage events) have a pattern to follow.

### Negative

- The handoff is asynchronous and eventually-consistent: `generate-correction.ts`'s HTTP response returns before the `ChangePlan` exists, so `Finding.changePlanId` isn't set synchronously — the UI's "Generate fix" button shows `correction-proposed` immediately but the actual Change Plan may take a moment to appear. This is a real, if minor, UX gap.
- No dead-letter handling is configured yet on `OptimizationCorrectionGeneratedRule` — an event that `services/deployment` fails to process (e.g. a validation-workflow start failure) is currently only as durable as EventBridge's own retry behavior, with no explicit DLQ or alerting.

## Follow-up

- Add a DLQ to `OptimizationCorrectionGeneratedRule`'s target and an alarm on it, matching the observability minimums this codebase applies to critical async paths elsewhere.
- Consider whether the UI should poll `Finding.changePlanId` after calling "Generate fix" rather than assuming it's set by the time the response returns (it currently shows the finding's `correction-proposed` status without immediately linking to the still-forming Change Plan).
