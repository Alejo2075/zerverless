import { randomUUID } from "node:crypto";

import { checkCreditBudget } from "@zerverless/agent";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import type { MonitoringRun } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";

import { FindingRepository } from "../repositories/finding-repository.js";
import { MonitoringConfigRepository, MonitoringRunRepository } from "../repositories/monitoring-repository.js";
import { WorkloadModelReader } from "../repositories/workload-model-reader.js";
import { parseRateExpressionMs } from "../workflow/parse-rate-expression.js";
import { runOptimizationScanCore } from "../workflow/run-optimization-scan-core.js";

/** One usage unit per monitoring run: the budget caps how many runs (and so how much Bedrock spend) a config may use. Not money — there is no billing (ADR 036). */
const ESTIMATED_CREDITS_PER_RUN = 1;

/**
 * EventBridge-invoked on a fixed schedule (ADR 032) — the entry point for
 * Operate's optional continuous monitoring agent (docs/product.md). Every
 * enabled `MonitoringConfig` is checked for due-ness against its own
 * `scheduleExpression` and credit budget before anything runs; this
 * Lambda's IAM role has zero write/deploy grants on the customer's account
 * by construction (insights-service-stack.ts) — "cannot automatically
 * modify workloads" is enforced structurally, not just in logic.
 */
export function createPollMonitoringConfigsHandler(deps: {
  configs: MonitoringConfigRepository;
  runs: MonitoringRunRepository;
  workloadModels: WorkloadModelReader;
  findings: FindingRepository;
}) {
  return async (): Promise<void> => {
    const enabledConfigs = await deps.configs.listEnabled();

    for (const config of enabledConfigs) {
      const intervalMs = parseRateExpressionMs(config.scheduleExpression);
      if (!intervalMs) continue;

      const priorRuns = await deps.runs.listForWorkspace(config.workspaceId);
      const runsForThisConfig = priorRuns.filter(
        (run) => run.projectId === config.projectId && run.environmentName === config.environmentName,
      );
      const lastRun = runsForThisConfig.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
      if (lastRun && Date.now() - new Date(lastRun.startedAt).getTime() < intervalMs) continue;

      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const creditsUsedThisMonth = runsForThisConfig
        .filter((run) => new Date(run.startedAt) >= monthStart)
        .reduce((sum, run) => sum + run.creditsUsed, 0);

      const decision = checkCreditBudget({
        creditBudgetPerRun: config.creditBudgetPerRun,
        creditBudgetPerMonth: config.creditBudgetPerMonth,
        creditsUsedThisMonth,
        estimatedCreditsForThisRun: ESTIMATED_CREDITS_PER_RUN,
      });

      const now = new Date().toISOString();
      const run: MonitoringRun = {
        id: `monrun_${randomUUID()}`,
        workspaceId: config.workspaceId,
        projectId: config.projectId,
        environmentName: config.environmentName,
        status: decision.allowed ? "running" : "budget-exceeded",
        creditsUsed: 0,
        findingIds: [],
        startedAt: now,
      };
      await deps.runs.create(run);

      if (!decision.allowed) {
        await deps.runs.save({ ...run, completedAt: new Date().toISOString() });
        continue;
      }

      const findings = await runOptimizationScanCore(
        { workloadModels: deps.workloadModels, findings: deps.findings },
        {
          workspaceId: config.workspaceId,
          projectId: config.projectId,
          environmentName: config.environmentName,
          categories: config.categories.length > 0 ? config.categories : undefined,
        },
      );

      await deps.runs.save({
        ...run,
        status: "completed",
        creditsUsed: ESTIMATED_CREDITS_PER_RUN,
        findingIds: findings.map((f) => f.id),
        completedAt: new Date().toISOString(),
      });
    }
  };
}

const env = loadInsightsServiceEnv();
createTelemetry("insights-poll-monitoring-configs");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createPollMonitoringConfigsHandler({
  configs: new MonitoringConfigRepository(table),
  runs: new MonitoringRunRepository(table),
  workloadModels: new WorkloadModelReader(table),
  findings: new FindingRepository(table),
});
