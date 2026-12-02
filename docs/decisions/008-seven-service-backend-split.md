# ADR 008: Split the Backend Into Seven Independently Deployable Serverless Services

## Status

Accepted

Amended by ADR 036 — `services/billing` was dropped; the backend is six services.

## Context

The backend needs to cover authentication and workspace management, AWS and GitHub connections, resource discovery, AI-assisted generation, operational and optimization analysis, deployment review and execution, and usage billing.

A single monolithic backend service handling all of this would mix unrelated concerns behind one deployable unit: a bug or a slow release in billing would sit in the same blast radius as discovery or deployment. It would also make it harder to apply narrowly scoped IAM permissions per capability, since one Lambda execution role would end up needing access to everything.

Splitting into one service per bounded capability requires deciding how many services, where the boundaries sit, and how they share data — addressed here and in ADR 007.

## Decision

The backend is split into seven independently deployable services under `services/*`:

- `services/identity` — authentication, workspaces, projects, environments, authorization
- `services/connections` — AWS account connections, GitHub repository connections
- `services/discovery` — AWS resource discovery, workload modeling
- `services/generation` — AI-assisted architecture and code generation
- `services/insights` — operational analysis and optimization checks
- `services/deployment` — Change Plan review, approval, deployment orchestration, verification
- `services/billing` — usage tracking, credits, billing integration

Operational analysis and optimization are one service (`services/insights`), not two. They share the same Finding entity, read the same AWS telemetry (CloudWatch, resource configuration, deployment history), and `docs/product.md`'s own Core Product Loop already treats "Operate or Optimize" as a single step. Splitting them would mean building the same "read telemetry, produce a Finding" plumbing twice for no isolation benefit, since they don't have different security boundaries or different failure domains.

`services/connections` is kept separate from `services/identity` even though both are "access management," because it handles customer AWS credentials and cross-account IAM roles — a materially different, more sensitive security boundary than user authentication, and one that benefits from its own narrowly scoped IAM permissions.

Each service is a self-contained serverless unit — its own Lambda handlers, workers, and Step Functions workflows as needed — sharing only `packages/*` for domain logic and contracts, and the core DynamoDB table for data (ADR 007). A single API Gateway exposes one public API; each service owns the routes and handlers for its own domain.

## Consequences

### Positive

- Each service can be deployed, scaled, and permissioned independently.
- IAM permissions can be scoped per service instead of one broad role for the whole backend.
- A failure or slow deployment in one service (e.g., billing) does not block others.
- Service boundaries map directly to `docs/product.md`'s product capabilities, keeping the codebase and the product model in sync.

### Negative

- Seven services means seven CDK stacks, seven sets of IAM policies, and seven deployment pipelines to maintain instead of one.
- Cross-service coordination rules (who owns which entity, when to call another service's API vs. read shared data) must be followed consistently — see Service Interaction and Data Ownership in `docs/architecture.md`.
- Adding an eighth service later means updating this list, the entity-ownership list in ADR 007, and the repository tree in `docs/architecture.md`.

## Follow-up

Revisit `services/insights`'s scope if operational analysis and optimization diverge enough in access patterns or scale to justify splitting them later. Revisit `services/connections` vs `services/identity` only if a stronger isolation requirement emerges (e.g., a compliance boundary neither currently has).
