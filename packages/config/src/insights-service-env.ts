import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/insights`' HTTP handlers and Step Functions task handlers (Operate + Optimize, ADR 008). */
export const insightsServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  EVIDENCE_BUCKET_NAME: z.string().min(1),
  /** Findings/investigation analysis + polish (ADR 032) — read/explain task, distinct cost-quality tradeoff from planning or codegen. */
  BEDROCK_ANALYSIS_MODEL_ID: z.string().min(1),
  /** Optimize's generated corrections (C3) — reuses the same tier services/generation uses for per-file content generation. */
  BEDROCK_CODEGEN_MODEL_ID: z.string().min(1),
  /**
   * The InvestigationWorkflow/OptimizationScanWorkflow state machine ARNs —
   * only their respective start handlers read these. Optional here for the
   * same circular-CloudFormation-dependency reason as GENERATION_WORKFLOW_ARN.
   */
  INVESTIGATION_WORKFLOW_ARN: z.string().min(1).optional(),
  OPTIMIZATION_SCAN_WORKFLOW_ARN: z.string().min(1).optional(),
});

export type InsightsServiceEnv = z.infer<typeof insightsServiceEnvSchema>;

export function loadInsightsServiceEnv(env: NodeJS.ProcessEnv = process.env): InsightsServiceEnv {
  return loadEnv(insightsServiceEnvSchema, env);
}
