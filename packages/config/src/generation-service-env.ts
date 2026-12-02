import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/generation`'s HTTP handlers and Step Functions task handlers. */
export const generationServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  ARTIFACTS_BUCKET_NAME: z.string().min(1),
  /** Chat/spec-building + file-manifest planning (ADR 021, ADR 025) — the harder-reasoning model. */
  BEDROCK_PLANNING_MODEL_ID: z.string().min(1),
  /** Per-file content generation (ADR 025) — higher call volume, cheaper model. */
  BEDROCK_CODEGEN_MODEL_ID: z.string().min(1),
  CODEBUILD_PROJECT_NAME: z.string().min(1),
  /**
   * The GenerationWorkflow state machine's ARN — only `start-generation`'s
   * handler reads this. Optional here for the same circular-CloudFormation-
   * dependency reason as `DISCOVERY_WORKFLOW_ARN` (see discovery-service-env.ts):
   * the state machine's own task Lambdas can't depend on its ARN.
   */
  GENERATION_WORKFLOW_ARN: z.string().min(1).optional(),
});

export type GenerationServiceEnv = z.infer<typeof generationServiceEnvSchema>;

export function loadGenerationServiceEnv(
  env: NodeJS.ProcessEnv = process.env,
): GenerationServiceEnv {
  return loadEnv(generationServiceEnvSchema, env);
}
