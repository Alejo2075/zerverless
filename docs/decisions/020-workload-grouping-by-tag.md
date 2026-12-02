# ADR 020: "Workload" Grouping Uses a Resource Tag, Not the Relationship Graph

## Status

Accepted

## Context

ADR 017 built the discovery relationship graph (`packages/workload-model`'s `buildRelationships`) to infer edges like "this queue triggers this Lambda" or "this API Gateway routes to this Lambda." Phase 5's UI initially used that same graph as the grouping mechanism for "By workload": resources were unioned into one group whenever a discovered relationship connected them (directly, or via a shared CloudFormation stack that a relationship crossed into).

Testing against the dev account — which has both this repo's own ~11 Zerverless stacks and an unrelated pre-existing project ("Nautacloud," ~9 stacks, same AWS account) — showed this was the wrong signal, for two reasons a real user caught immediately:

1. **Real parts of one product routinely show zero discovered relationship.** No collector infers "this Lambda reads/writes this DynamoDB table via an IAM grant" — that would require parsing IAM policies attached to each Lambda's execution role, which nothing in `packages/aws/src/discovery/*` does. So `zerverless-data-dev`'s table, `zerverless-identity-dev`'s Cognito pool, `zerverless-platform-dev`, `zerverless-site-dev`, `zerverless-events-dev`, and `zerverless-foundation-dev` never connected to anything and each showed as its own isolated "workload," even though every one of them is unmistakably part of the same product.
2. **Relationship connectivity answers the wrong question.** "What talks to what at runtime" is not the same question as "what is one product, deployed and owned as a unit." Two unrelated products can share infrastructure (this account's own `zerverless-api-dev` HttpApi is invoked by three separate backend service stacks — a relationship exists, but that's a *within-product* structure, not evidence of a product boundary), and a real product boundary can exist with zero relationship edges crossing it (the data store case above).

## Decision

**"By workload" groups resources by the application-identifying resource tag they carry** (`packages/workload-model`'s `deriveAppName`, checking `Project`/`project`/`Application`/`application`/`App`/`app` in that priority order — this repo's own CDK apps set `Project` via `Tags.of(app).add("Project", "zerverless")` in `infrastructure/bin/app.ts`; Nautacloud's separately-deployed CDK app does the equivalent, confirmed by inspecting its actual resource tags in the shared dev account).

Fetched via `packages/aws/src/discovery/tags.ts`'s `collectResourceTags`, one paginated `resourcegroupstaggingapi:GetResources` call per discovery run (not one `ListTags`/`GetTags` call per resource per service) — the exact use case `read-policy.ts`'s `tag:GetResources`/`GetTagKeys`/`GetTagValues` actions were already granted for (ADR 014) and left unused until now. **No new IAM permission, no customer template version bump** — this only adds discovery-side code.

CloudFormation stack membership (`WorkloadResource.stackName`, `packages/aws/src/discovery/stack-resources.ts`, added earlier in Phase 5) is **not replaced** — it becomes a secondary, within-app organizational level. One product is normally several stacks (foundation, data, one stack per backend service, site, platform, ...); the UI shows app → stack → resource, collapsing the stack level when an app happens to be exactly one stack.

The relationship graph is not discarded — it still drives the on-demand "Relationships" detail shown when a resource is selected, and the relationship-count hint in the "By type" tab. It stops being a *grouping* mechanism.

Resources with no matching tag land in a flat "Untagged" bucket — not sub-grouped further, since this is the fallback/exception path, not the primary view.

## Consequences

### Positive

- "By workload" now shows exactly as many top-level groups as there are real products in the account (two, in the dev account: Zerverless, Nautacloud), each one **complete** — API, auth, queues, database, storage, everything — regardless of whether any relationship was ever discovered between its pieces.
- No new IAM surface: the tagging actions needed were already part of the v2 customer template (ADR 014/019's template evolution), granted for exactly this purpose and simply not implemented until now.
- `WorkloadResource.tags` — present in the domain model since Phase 5's first build but always `{}` (documented as a deferred enrichment pass) — is now populated for real, as a direct side effect.

### Negative

- Depends on the deploying team having tagged their stacks with one of a short list of common app-identifying keys. An account that doesn't tag consistently gets everything in "Untagged" — no worse than before this ADR (previously it would have been scattered into many small relationship-based groups instead), but not solved either.
- The tag-key list (`Project`, `Application`, `App`, and casing variants) is a fixed heuristic, not configurable per workspace. A customer using a different convention (e.g. `team`, `product-line`) gets no grouping benefit until that's added.
- `resourcegroupstaggingapi:GetResources` doesn't cover every AWS resource type uniformly; a resource type it doesn't support falls back to "Untagged" the same as a genuinely untagged one, with no way to distinguish the two cases from the UI today.

## Follow-up

- Per-workspace-configurable app tag key, once a real customer's tagging convention differs from this heuristic.
- Revisit if `resourcegroupstaggingapi` coverage gaps turn out to matter for a supported resource type in practice.
