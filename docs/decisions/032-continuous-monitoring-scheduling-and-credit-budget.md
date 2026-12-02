# ADR 032: Continuous Monitoring Scheduling and Credit-Budget Enforcement

## Status

Accepted

Amended by ADR 036 — "credits" are internal AI usage units capping Bedrock spend in the installation's own account, not money.

## Context

`docs/product.md`: *"An optional continuous monitoring agent may detect meaningful findings using a configurable credit budget. The monitoring agent cannot automatically modify workloads in the MVP."* No scheduling infrastructure exists anywhere in this codebase before this — confirmed by grep, no `Rule`/`Schedule` construct triggers any Step Functions workflow or Lambda in any existing stack.

Two scheduling designs were considered: (a) one EventBridge Schedule/Rule provisioned per enabled `MonitoringConfig` (one workspace+project+environment); (b) a single, fixed-rate polling Rule that checks every enabled config's own due-ness each time it fires.

## Decision

**Scheduling**: option (b) — one `PollMonitoringConfigsSchedule` `Rule` (`rate(15 minutes)`) invokes `poll-monitoring-configs.ts`, which queries every `enabled: true` `MonitoringConfig` across all workspaces (via a sparse GSI1 index — `MonitoringConfigRepository.save()` only writes `GSI1PK`/`GSI1SK` when `enabled: true`, so the query never scans disabled configs) and, for each, checks whether its own `scheduleExpression` interval has elapsed since its last `MonitoringRun` before running anything. `scheduleExpression` supports EventBridge's `rate(<n> <unit>)` syntax only (parsed by `parse-rate-expression.ts`); cron expressions are not supported in this pass.

Chosen over per-config schedules because: infrastructure footprint stays bounded regardless of customer count (no N schedules to provision/tear down as configs are created/enabled/disabled), and credit-budget enforcement is naturally centralized in one place rather than needing to be re-implemented per schedule.

**Credit budget**: `packages/agent/src/credit-budget.ts`'s `checkCreditBudget()` — a pure function checking a run's estimated cost against both `creditBudgetPerRun` and `creditBudgetPerMonth` (the latter computed by summing `MonitoringRun.creditsUsed` for the current calendar month). A run that fails either check is recorded with `status: "budget-exceeded"` and does nothing further — no scan, no Bedrock call. The credit estimate itself (`ESTIMATED_CREDITS_PER_RUN = 1`, flat) is informational only, since `services/billing` doesn't exist yet — the same accepted-gap pattern ADR 022 established for `ApplicationSpec.estimatedAwsCostImpact`.

**"Cannot automatically modify workloads"**: enforced structurally, not just in application logic — `poll-monitoring-configs.ts`'s Lambda role (`PollMonitoringConfigsFunction`, `insights-service-stack.ts`) has zero write/deploy IAM grants of any kind on the customer's account. It can only read (via the same `InsightsAssumeReadRoleRole` every other Operate/Optimize Lambda uses) and write `Finding`/`MonitoringRun` records to Zerverless's own table.

## Consequences

### Positive

- Bounded, predictable infrastructure regardless of how many workspaces enable monitoring.
- The "cannot modify workloads" guarantee doesn't depend on anyone remembering to check it in code — it's IAM-level.

### Negative

- 15-minute polling granularity means a config's actual first run after being enabled can lag up to 15 minutes behind expectation, and `scheduleExpression`s finer than 15 minutes are not meaningfully honored (the poller itself only fires that often). Acceptable for an initial "optional continuous monitoring" feature; revisit if sub-15-minute monitoring becomes a real requirement.
- No cron support — a workspace wanting "every day at 9am" instead of "every 24 hours" can't express that yet.

## Follow-up

- If per-config timing precision becomes a real requirement, revisit per-config EventBridge Schedules (option (a)) — the credit-budget check itself doesn't need to change, only where it's invoked from.
- `services/billing`'s eventual existence should turn `ESTIMATED_CREDITS_PER_RUN` into a real, per-check-cost-aware estimate rather than a flat constant.
