# ADR 035: Generated-Correction Bedrock Cost Has No `services/billing` Authorization Gate Yet

## Status

Accepted

Amended by ADR 036 — no billing gate will be added; Bedrock cost is the installation operator's own AWS bill.

## Context

`generate-correction.ts` makes a real Bedrock `Converse` call (codegen tier) every time a user clicks "Generate fix" on an Optimize finding, and continuous monitoring's `poll-monitoring-configs.ts` runs scans on a schedule. `services/billing` (Phase 10 — Monetize, per `docs/roadmap.md`'s development order) doesn't exist yet, so there is no real authorization gate checking a workspace's remaining credits before either of these actions spends real Bedrock cost.

This is the same situation ADR 022 already documented for Create: *"The AI-estimated `estimatedAwsCostImpact`/`estimatedUsage` fields... are surfaced as plain text in the UI... there is no real authorization gate against them, since `services/billing` (Phase 9) doesn't exist yet."* (ADR 022 called it Phase 9 at the time; billing has since moved later in the roadmap, but the gap itself is identical in kind.)

## Decision

Accept the gap, informationally, for both of Optimize's cost-incurring actions:

- **`generate-correction.ts`**: any workspace member can trigger a codegen-tier Bedrock call per finding, with no credit check. The only throttle is ADR 028's existing role requirements on downstream approval (which doesn't gate *generation*, only *deployment*) and the finding must not already have a `changePlanId` (prevents duplicate generation of the same correction, not a cost control).
- **Continuous monitoring**: `checkCreditBudget()` (ADR 032) *does* enforce `MonitoringConfig`'s own `creditBudgetPerRun`/`creditBudgetPerMonth` — but the credit estimate it checks against (`ESTIMATED_CREDITS_PER_RUN = 1`) is a flat, informational constant, not derived from real Bedrock token pricing. This is a real budget *mechanism* with a fake cost *number* behind it — better than Create's total absence of a check, but still not a real cost gate.

No workspace-level credit balance exists anywhere in this codebase to check against, so a "real" gate isn't buildable yet regardless of intent — this ADR documents the gap rather than inventing a placeholder billing system ahead of Phase 10.

## Consequences

### Positive

- Optimize ships without waiting on `services/billing`, consistent with the roadmap's own phase ordering (`CLAUDE.md`: don't build ahead of the active phase).
- Continuous monitoring's budget mechanism, even with a placeholder cost number, still bounds *how often* scans run and gives workspaces a real lever (`creditBudgetPerRun`/`creditBudgetPerMonth`) that will become meaningful the moment `services/billing` supplies a real cost estimate — no rework needed at that point, just a better number.

### Negative

- A workspace member could generate corrections for every Optimize finding in rapid succession with zero cost friction — acceptable for the current single/small-team usage pattern this phase targets, not acceptable at scale or in a multi-tenant-adversarial sense.
- `ESTIMATED_CREDITS_PER_RUN`'s flat value means a monitoring config's `creditBudgetPerMonth` doesn't actually reflect real spend — a workspace could believe it's controlling cost more precisely than it is.

## Follow-up

- When `services/billing` exists, this is the first thing it should gate: replace `ESTIMATED_CREDITS_PER_RUN`'s flat constant with a real per-call cost estimate, and add a credit check to `generate-correction.ts` mirroring `checkCreditBudget()`'s shape.
- Revisit whether `generate-correction.ts` needs its own rate limit (independent of billing) before `services/billing` lands, if usage patterns show this becoming a real cost concern sooner.
