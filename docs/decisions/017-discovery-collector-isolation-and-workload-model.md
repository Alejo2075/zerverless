# ADR 017: Per-Service Discovery Collectors and a Normalized Workload Model Package

## Status

Accepted

## Context

`docs/architecture.md`'s Discovery Architecture section fixes the pipeline shape (`Request Discovery → Assume Read Role → Collect Supported Resources → Normalize Resources → Build Relationships → Associate Project and Environment → Compare Desired and Deployed State → Store Workload Model → Produce Findings`) and states that "discovery collectors should be isolated by service so support can expand without changing the complete system," and that "the workload model should not expose raw AWS SDK responses as the primary domain representation." Neither statement says *where the boundary lives* or *what "normalized" means concretely* — that has to be settled before ten collectors (Lambda, API Gateway, DynamoDB, SQS, EventBridge, CloudWatch, Step Functions, SNS, S3, Cognito) get built, because the boundary is expensive to move once collectors exist on both sides of it.

Two failure modes are possible if this isn't decided explicitly:

1. Collectors return each AWS SDK's native response shape, and every downstream consumer (relationship-building, drift comparison, the future Phase 9 Optimize checks) ends up branching on `service === "lambda" ? raw.Configuration.MemorySize : ...` — the SDK response shape becomes the de facto domain model by accretion, exactly what the architecture doc rules out.
2. Normalization and relationship-inference logic live inside `services/discovery` directly, coupled to its Lambda handlers — meaning Phase 9's Optimize checks, which need to read the same normalized resources, either duplicate the logic or take a dependency on a backend service instead of a shared package (violating the service-ownership split in ADR 008).

## Decision

**Collectors are isolated per AWS service, in `packages/aws/src/discovery/<service>.ts`.** Each exports a `collect(session: AwsCredentials): Promise<Raw<Service>Resources>` with zero knowledge of any other service's shape or of the normalized model. Collectors are read-only, paginated SDK wrappers — no business logic, no cross-service reasoning.

**The normalized model lives in a new `packages/workload-model`**, with no AWS SDK dependency:

- `WorkloadResource`: `id`, `arn`, `service`, `type`, `name`, `region`, `accountId`, `tags`, `configuration` (a normalized, service-specific subset — never the raw SDK response).
- `ResourceRelationship`: `fromResourceId`, `toResourceId`, `kind` (`"invokes" | "triggers" | "reads" | "writes" | "routes-to" | ...`).
- One mapping function per service, `<service>ToWorkloadResources(raw): WorkloadResource[]`, converting that collector's raw output into the shared shape.
- A relationship-builder that operates **only on already-normalized `WorkloadResource[]`** — never on raw SDK responses — inferring edges from fields already present on both sides (e.g. an event-source ARN on a Lambda matching a queue's ARN).

`services/discovery`'s workflow orchestrates: call collectors (via `packages/aws`) → map to normalized resources (via `packages/workload-model`) → build relationships (via `packages/workload-model`) → persist (via its own repositories). The service itself contains no normalization or relationship logic — it wires the packages together and owns persistence, HTTP, and the Step Functions task handlers.

## Consequences

### Positive

- Adding an eleventh supported AWS service means one new collector + one new mapper, touching neither the relationship-builder, the workflow, nor any downstream consumer.
- `packages/workload-model` has no AWS SDK dependency, so it's cheap to unit-test with fixture data and safe to depend on from Phase 9's `packages/checks` without pulling in AWS credentials handling.
- The relationship-builder is testable in isolation against fixture `WorkloadResource[]` arrays, without mocking any AWS API.

### Negative

- Ten collectors is ten small modules with independent pagination/throttling/error-handling to get right, rather than one shared "collect everything" function — more surface area, but isolated per architecture.md's explicit requirement.
- Every new supported service needs coordinated changes across three places (`packages/aws` collector, `packages/workload-model` mapper, the Step Functions `Map` state's branch list) — deliberate, not accidental, but worth naming so it isn't mistaken for over-engineering.

## Follow-up

- `packages/checks` (Phase 9) will be the second consumer of `packages/workload-model` — if its needs turn out to require fields this ADR's `WorkloadResource.configuration` doesn't carry, extend the mapper, don't fork the model.
