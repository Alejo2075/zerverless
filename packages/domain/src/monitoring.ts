import type { FindingCategory } from "./finding.js";

/**
 * Operate's optional continuous monitoring agent (docs/product.md): runs on
 * a schedule with a configurable credit budget, never writes to the
 * customer account (ADR 032). One config per project+environment.
 */
export interface MonitoringConfig {
  workspaceId: string;
  projectId: string;
  environmentName: string;
  enabled: boolean;
  /** EventBridge rate/cron expression the polling Rule checks this config's due-ness against. */
  scheduleExpression: string;
  creditBudgetPerRun: number;
  creditBudgetPerMonth: number;
  categories: FindingCategory[];
  updatedAt: string;
}

export type MonitoringRunStatus = "scheduled" | "running" | "completed" | "budget-exceeded" | "failed";

export interface MonitoringRun {
  id: string;
  workspaceId: string;
  projectId: string;
  environmentName: string;
  status: MonitoringRunStatus;
  creditsUsed: number;
  findingIds: string[];
  error?: { reason: string; message: string };
  startedAt: string;
  completedAt?: string;
}
