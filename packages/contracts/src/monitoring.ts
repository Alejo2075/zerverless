import { z } from "zod";

import { findingCategorySchema } from "./findings.js";

export const monitoringConfigSchema = z.object({
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  enabled: z.boolean(),
  scheduleExpression: z.string(),
  creditBudgetPerRun: z.number(),
  creditBudgetPerMonth: z.number(),
  categories: z.array(findingCategorySchema),
  updatedAt: z.string(),
});
export type MonitoringConfigResponse = z.infer<typeof monitoringConfigSchema>;

export const putMonitoringConfigRequestSchema = z.object({
  enabled: z.boolean(),
  scheduleExpression: z.string().min(1),
  creditBudgetPerRun: z.number().nonnegative(),
  creditBudgetPerMonth: z.number().nonnegative(),
  categories: z.array(findingCategorySchema),
});
export type PutMonitoringConfigRequest = z.infer<typeof putMonitoringConfigRequestSchema>;

export const getMonitoringConfigResponseSchema = z.object({ config: monitoringConfigSchema.nullable() });
export type GetMonitoringConfigResponse = z.infer<typeof getMonitoringConfigResponseSchema>;

export const putMonitoringConfigResponseSchema = z.object({ config: monitoringConfigSchema });
export type PutMonitoringConfigResponse = z.infer<typeof putMonitoringConfigResponseSchema>;

export const monitoringRunStatusSchema = z.enum([
  "scheduled",
  "running",
  "completed",
  "budget-exceeded",
  "failed",
]);

export const monitoringRunSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  status: monitoringRunStatusSchema,
  creditsUsed: z.number(),
  findingIds: z.array(z.string()),
  error: z.object({ reason: z.string(), message: z.string() }).optional(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
});
export type MonitoringRunResponse = z.infer<typeof monitoringRunSchema>;
