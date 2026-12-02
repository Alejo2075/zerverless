# ADR 029: `Finding` Entity Shared by Operate and Optimize, Owned by `services/insights`

## Status

Accepted

## Context

ADR 008 already decided Operate and Optimize are one backend service (`services/insights`) because "they share the same Finding entity, read the same AWS telemetry... splitting them would mean building the same 'read telemetry, produce a Finding' plumbing twice for no isolation benefit." That ADR stated the intent but didn't specify the entity's actual shape — this ADR does, as part of implementing Phase 8/9 together.

`docs/architecture.md`'s domain model already describes `Finding` at a high level: "Type, Category, Severity, Confidence, Evidence, Impact, Explanation, Recommendation, Status, Related resources." The existing `DriftFinding` (`packages/domain/src/workload-model.ts`) is not a fit — it's deliberately scoped to CloudFormation drift only (ADR 019) and has none of Operate/Optimize's required fields (confidence, impact, recommendation, category).

## Decision

`packages/domain/src/finding.ts` defines `Finding` with:

- `source: "operate" | "optimize"` — which pillar produced it, since they share the type but the UI (and continuous monitoring's category filter) still needs to distinguish them.
- `type: "incident" | "anomaly" | "opportunity"` — Operate findings are typically `incident`/`anomaly`, Optimize findings are `opportunity`.
- `category` — the six categories from `docs/product.md`'s Optimize section (cost, security, reliability, performance, scalability, observability), reused for Operate findings too where applicable.
- `evidence: FindingEvidenceItem[]` — `{kind, summary, s3Ref?}`, where `s3Ref` points into the evidence bucket for raw content, never inlined (mirrors ADR 024's manifest-in-DynamoDB/content-in-S3 pattern).
- `checkId`/`checkVersion` — set only for Optimize findings, linking back to the `packages/checks` module and version that produced it (ADR 033).
- `changePlanId` — set once a correction has been generated and handed off (ADR 034); the presence of this field is how the UI knows to show "review the Change Plan" instead of "generate fix."
- `status: "open" | "investigating" | "correction-proposed" | "resolved" | "dismissed"` — a lifecycle independent of any Change Plan's own status.

Both `run-optimization-scan-core.ts` (Optimize) and `produce-findings.ts` (Operate) construct `Finding` records exclusively through `packages/agent`'s `buildFinding()` helper — the one place a well-formed record gets assembled, so the two flows cannot drift into producing differently-shaped results.

## Consequences

### Positive

- One list endpoint, one detail screen, one repository — `FindingRepository` and the `FindingsTable` UI component are shared verbatim between Operate and Optimize, confirming ADR 008's premise held up in practice.
- `source` and `checkId`/`checkVersion` give enough provenance to filter/explain a finding without needing two entities.

### Negative

- `Finding`'s field set is a union of what Operate and Optimize each need — some fields (`checkId`, `checkVersion`) are always empty for Operate findings, and `type: "opportunity"` is always true for Optimize findings. Acceptable: the alternative (two entities with near-identical shapes) is exactly the duplication ADR 008 already rejected.

## Follow-up

- If Operate ever needs its own `packages/checks`-style versioned detector (not just ad-hoc Bedrock investigation), revisit whether `checkId`/`checkVersion` should be renamed to something source-agnostic.
