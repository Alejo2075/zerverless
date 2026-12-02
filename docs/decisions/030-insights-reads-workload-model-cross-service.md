# ADR 030: Cross-Service Read — `services/insights` Reads `services/discovery`'s `WorkloadModel` Directly

## Status

Accepted

## Context

Both Operate's investigation workflow and Optimize's check runner need the current `WorkloadModel` — the normalized resource/relationship snapshot `services/discovery` produces (ADR 017). Every prior cross-service data access in this codebase has been a **read of another service's entity via the shared table** (ADR 007's whole reason for existing) — e.g. `services/generation` reads `AwsConnection` (owned by `services/connections`), `services/deployment` reads `GeneratedProject` (owned by `services/generation`). No service before now has needed to read a *different* service's entity type as a routine part of its own core workflow, rather than an occasional lookup — `services/insights` reading `WorkloadModel` on every investigation and every optimization scan is a heavier, more central dependency than those precedents.

Two options were considered: (a) a narrow IAM grant on `services/insights`' Lambda roles to read the `WORKLOADMODEL` key pattern directly, same mechanism as every existing cross-service read; (b) a dedicated read API exposed by `services/discovery` (e.g. `GET /internal/workload-models/{id}`) that `services/insights` calls over HTTP.

## Decision

Option (a) — a narrow `dynamodb:GetItem`/`dynamodb:Query` IAM grant on `services/insights`' Lambda roles, scoped to the `WORKLOADMODEL` key pattern, exactly like every existing cross-service read in this codebase. `WorkloadModelReader` (`services/insights/src/repositories/workload-model-reader.ts`) is a thin, read-only wrapper — it never writes, and `services/discovery` remains the sole owner of writes to this entity type (ADR 007).

Reasoning: introducing an internal HTTP API for this one read would be the first internal-service-to-service HTTP call in the app (every other cross-service interaction is either a shared-table read or an EventBridge event, see ADR 034), adding a new authentication/authorization scheme, a new failure mode (network call vs. a DynamoDB read that's already covered by the same IAM boundary every other read uses), and operational surface (a new route, new latency, new timeout behavior) for no isolation benefit over the pattern ADR 007 already established. The shared table was chosen specifically so services could read each other's data without needing a service mesh.

## Consequences

### Positive

- No new infrastructure, no new failure mode, no new auth scheme — reuses the exact mechanism (and its established trust: read-only, entity-type-scoped, `ForAllValues:StringLike` on `dynamodb:LeadingKeys`) every other cross-service read already relies on.
- `services/discovery` doesn't need to build or maintain an internal API surface for a single, always-fresh-enough read.

### Negative

- `services/insights` now has an implicit dependency on `WorkloadModel`'s exact DynamoDB item shape (not just a versioned API contract) — a breaking change to that shape in `services/discovery` needs to account for `services/insights` as a consumer, the same coordination cost ADR 007's design already accepts for every shared-table reader.
- This is the first time a service's *core, high-frequency* workflow (not an occasional lookup) depends on another service's entity — worth revisiting if a third or fourth service ever needs the same read, at which point a dedicated internal read API might pay for itself.

## Follow-up

- If `services/insights`' read pattern (querying by workspace/project/environment) ever needs an index `services/discovery` doesn't already maintain for its own purposes, that's a signal to reconsider option (b).
