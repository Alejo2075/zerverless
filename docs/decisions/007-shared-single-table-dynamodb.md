# ADR 007: Use One Shared Single-Table DynamoDB Design Across Backend Services

## Status

Accepted

## Context

The backend is split into seven independently deployable services (`identity`, `connections`, `discovery`, `generation`, `insights`, `deployment`, `billing`), each owning a distinct part of the domain model.

A strict database-per-service split would require every cross-service read (for example, `discovery` reading the AWS Account Connection owned by `connections`, or `insights` reading the Workload Model owned by `discovery`) to go through a network call to the owning service's API. Given how tenant-scoped and interrelated this domain model is — most operations touch a Workspace, a Project, and an Environment regardless of which service handles them — that cost would be paid on nearly every request.

## Decision

All backend services share one core DynamoDB table, using single-table design.

- Each entity type has exactly one owning service for writes, enforced by IAM policy on that service's Lambda execution role (a service can only `PutItem`/`UpdateItem` on its own entity-type prefix).
- Any service may read any entity directly from the shared table through a defined access pattern (partition key or GSI). Reads never require a network call to another service.
- A service that needs an entity created outside its ownership calls the owning service's API instead of writing to the table directly.
- Tenant isolation is enforced both in application code (workspace-boundary validation on every request) and, where the access pattern allows it, through DynamoDB IAM conditions restricting `dynamodb:LeadingKeys` to the caller's workspace.

Entity ownership:

- `services/identity` — User, Workspace, Project, Environment, Membership
- `services/connections` — AWS Account Connection, Repository Connection
- `services/discovery` — Workload Model
- `services/insights` — Finding
- `services/deployment` — Change Plan, Deployment
- `services/billing` — Usage Record

## Consequences

### Positive

- Cross-service reads are fast (a table read, not a network hop) and remain consistent, avoiding eventual-consistency bugs from event-carried state.
- Services stay independently deployable for writes and business logic even though they share storage.
- One table to operate, back up, and monitor for the MVP.

### Negative

- Table schema is a shared contract across all services; changing an access pattern can affect more than one service and needs coordination.
- IAM policies must be kept precise per service to preserve write ownership — a misconfigured policy could let a service write outside its entity type.
- Single-table design has a steeper modeling learning curve than one table per entity.

## Follow-up

Revisit if a specific service's access patterns or scale profile diverge enough to justify splitting it into its own table.
