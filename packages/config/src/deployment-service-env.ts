import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/deployment`'s HTTP handlers and Step Functions task handlers. */
export const deploymentServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  DEPLOYMENT_VALIDATE_PROJECT_NAME: z.string().min(1),
  DEPLOYMENT_DEPLOY_PROJECT_NAME: z.string().min(1),
  /**
   * The ChangePlanValidationWorkflow state machine's ARN — only
   * create-change-plan's handler reads this. Optional here for the same
   * circular-CloudFormation-dependency reason as GENERATION_WORKFLOW_ARN.
   */
  CHANGE_PLAN_VALIDATION_WORKFLOW_ARN: z.string().min(1).optional(),
});

export type DeploymentServiceEnv = z.infer<typeof deploymentServiceEnvSchema>;

export function loadDeploymentServiceEnv(
  env: NodeJS.ProcessEnv = process.env,
): DeploymentServiceEnv {
  return loadEnv(deploymentServiceEnvSchema, env);
}
