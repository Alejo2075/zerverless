# ADR 018: Discovery Orchestrated by a Step Functions State Machine

## Status

Accepted

## Context

`docs/architecture.md` states that "long-running actions such as discovery... should not execute inside synchronous API requests" and separately lists "workload discovery" as a canonical example of the kind of operation Step Functions should coordinate: multi-step, may run for several minutes, needs retries, checkpoints, and visible execution state. It also names `DiscoveryStarted`/`DiscoveryCompleted` as events the system should distribute over EventBridge.

The discovery pipeline touches ten independent AWS services per run (ADR 017). A naive implementation — one Lambda that loops over all ten collectors sequentially inside a single invocation — has two structural problems:

1. **A single throttled or erroring service call fails the entire discovery**, even though the other nine collectors succeeded and their results are still useful. Nothing in the roadmap's Done criteria requires all-or-nothing discovery, and users are better served by a partial result plus a visible per-service failure than by nothing.
2. **Lambda's timeout is a hard ceiling** on how much collection, normalization, relationship-building, and drift comparison can happen in one invocation — and that ceiling gets tighter as more services are added, not looser.

## Decision

Discovery runs as a single **Standard** Step Functions state machine, `DiscoveryWorkflow`, with one state per architecture.md pipeline phase:

```text
AssumeReadRole
→ CollectResources (Map state, one branch per supported service, per-branch Catch)
→ Normalize
→ BuildRelationships
→ CompareState
→ StoreWorkloadModel
→ ProduceFindings
```

`CollectResources` is a `Map` state over the ten supported services (ADR 017's collector list), each branch independently retried and caught — one service's failure produces a partial-failure record for that branch and lets the other nine proceed; it does not fail the map or the execution.

The HTTP handler (`POST .../discoveries`) only starts the execution (`StartExecution`) and returns `202` with the `discoveryId` (the execution name/ARN, opaque to the client). It never waits on the result. `DiscoveryStarted` is emitted from the state machine's first state (or via `StartExecution`'s own EventBridge integration), `DiscoveryCompleted` from its terminal state (success or failure) — not from the API handler, so the event accurately reflects when work actually finished, not when it was requested.

Standard (not Express) Step Functions is chosen because discovery runs are minutes-long, need visible per-state execution history for debugging a failed run, and don't need Express's sub-second-latency/high-throughput profile — nothing about discovery is called at a rate or latency that needs it.

## Consequences

### Positive

- A throttled or newly-broken single AWS service (e.g. a Cognito API change) degrades one branch of one discovery run, not the whole feature.
- Step Functions' execution history gives free operational visibility into exactly which state a stuck or failed discovery is in — valuable for both Zerverless's own debugging and (later) surfacing to the user as discovery status.
- The API stays fast and synchronous per architecture.md's rule; discovery duration has no bearing on request latency.

### Negative

- More infrastructure to define and test than a single Lambda: one state machine definition, one task handler per state, IAM for each task's role, and CDK assertions covering the `Map` state's catch behavior.
- Step Functions Standard has per-execution cost and a 25,000-event history limit — not a concern at current scale (ten branches, seven top-level states), but worth remembering if the collector list grows substantially.

## Follow-up

- If a later phase needs sub-second discovery status without polling (e.g. a live progress bar), consider a WebSocket/AppSync subscription driven by the state machine's CloudWatch Events — not decided here, out of scope for Phase 5.
