import { z } from "zod";

import { loadEnv } from "./load-env.js";

/** Environment contract for `services/discovery`'s HTTP handlers and Step Functions task handlers. */
export const discoveryServiceEnvSchema = z.object({
  TABLE_NAME: z.string().min(1),
  GSI1_NAME: z.string().min(1),
  EVENT_BUS_NAME: z.string().min(1),
  /**
   * The DiscoveryWorkflow state machine's ARN — only `start-discovery`'s
   * handler actually reads this. Optional here (rather than a second env
   * schema) because setting it on the workflow's own task Lambdas would
   * create a circular CloudFormation dependency: the state machine already
   * depends on those Lambdas (it invokes them), so they cannot also depend on
   * the state machine's ARN.
   */
  DISCOVERY_WORKFLOW_ARN: z.string().min(1).optional(),
});

export type DiscoveryServiceEnv = z.infer<typeof discoveryServiceEnvSchema>;

export function loadDiscoveryServiceEnv(
  env: NodeJS.ProcessEnv = process.env,
): DiscoveryServiceEnv {
  return loadEnv(discoveryServiceEnvSchema, env);
}
