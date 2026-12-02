# ADR 010: Single-Table DynamoDB Key Convention — Workspace-and-Entity-Type Composite Partition Keys

## Status

Accepted

## Context

ADR 007 establishes one shared DynamoDB table across all seven backend services, with each entity type owned by exactly one service for writes, "enforced by IAM policy on that service's Lambda execution role (a service can only `PutItem`/`UpdateItem` on its own entity-type prefix)." That ADR does not define the actual key shape, and `docs/architecture.md` explicitly defers it: "the exact access patterns (partition keys, GSIs) should be documented separately once each service's queries are finalized." Phase 3 is the first phase to actually write to the table (User, Workspace, Membership, Project, Environment, all owned by `services/identity`), so the key scheme must be decided now, and every later service must follow the same convention — this is a data-model decision affecting all seven services and is very hard to reverse once data exists.

The constraint that makes the obvious choice wrong: DynamoDB's fine-grained IAM access control only exposes the `dynamodb:LeadingKeys` condition key, which matches against the **partition key** (with `StringLike` wildcard support) — there is no equivalent IAM condition for the sort key. If every workspace-owned entity type shared one flat partition key (`WORKSPACE#<id>`), restricting a service's Lambda role to only its own entity type would require inspecting the sort key at write time, which IAM policy cannot express. ADR 007's "own entity-type prefix" write restriction would be unenforceable.

## Decision

Partition keys embed the entity type, not just the tenant boundary:

- Workspace-owned entities: `PK = WORKSPACE#<workspaceId>#<ENTITY_TYPE>`
- The one entity type not nested under a workspace: `PK = USER#<userId>`

One overloaded global secondary index (`GSI1`) is reused across entity types via distinct key prefixes, rather than creating a dedicated GSI per entity type.

This makes both required constraints expressible in IAM simultaneously:

- **Static, per-service, entity-type restriction** (required now, per ADR 007): a service's Lambda role is scoped via `dynamodb:LeadingKeys` with `StringLike` on e.g. `WORKSPACE#*#PROJECT` — write access to projects across all workspaces, but nothing else.
- **Dynamic, per-request, workspace restriction** (not implemented in Phase 3, but the key scheme is shaped to support it later without a data migration): a scoped session could be restricted via `dynamodb:LeadingKeys` with `StringLike` on `WORKSPACE#<id>#*` — every entity type, but only within one caller's workspace.

Phase 3 access patterns (see `docs/plans/phase-3-onboard.md` for the full table):

| Entity | PK | SK | GSI1PK | GSI1SK |
|---|---|---|---|---|
| User | `USER#<userId>` | `PROFILE` | `EMAIL#<email>` | `USER#<userId>` |
| Workspace | `WORKSPACE#<id>#METADATA` | `METADATA` | `SLUG#<slug>` | `WORKSPACE#<id>` |
| Membership | `WORKSPACE#<id>#MEMBERSHIP` | `USER#<userId>` | `USER#<userId>` | `WORKSPACE#<id>` |
| Project | `WORKSPACE#<id>#PROJECT` | `PROJECT#<projectId>` | `PROJECT#<projectId>` | `PROJECT#<projectId>` |
| Environment | `WORKSPACE#<id>#ENVIRONMENT` | `PROJECT#<projectId>#ENV#<envName>` | — | — |

`userId` is the Cognito `sub`. Every future service (`connections`, `discovery`, `generation`, `insights`, `deployment`, `billing`) must follow this same `<ROOT>#<id>#<ENTITY_TYPE>` convention for its own entity types.

## Consequences

### Positive

- ADR 007's per-service write restriction is directly expressible as a static IAM policy, with no application-level trust required to enforce entity-type ownership.
- Leaves a documented path to add dynamic per-workspace session scoping later (defense-in-depth beyond the already-mandatory application-level workspace-boundary check) without changing any existing key.
- One GSI, reused by prefix, keeps the table's physical footprint small in Phase 3 while still supporting the lookups each entity needs (email dedup, slug uniqueness, reverse user→workspace, project→workspace resolution).

### Negative

- Every access pattern must be designed around this fixed key shape up front; an entity type that doesn't fit `<ROOT>#<id>#<ENTITY_TYPE>` well (none identified yet) would need a documented exception.
- Overloading one GSI across entity types means GSI item collections mix types by prefix, which requires care in query code (always filter/prefix-match, never scan GSI1 unfiltered).
- The dynamic per-request scoping this scheme enables is not implemented in Phase 3 — until it is, tenant isolation still relies on application-code validation as the primary control, with the static entity-type IAM restriction as the only enforced-in-IAM guarantee.

## Follow-up

Implement dynamic per-request `WORKSPACE#<id>#*` session-policy scoping (e.g., via STS `AssumeRole` with a session policy) as a hardening pass once a concrete driver (compliance requirement, incident, or customer ask) justifies the added complexity — not required for Phase 3.
