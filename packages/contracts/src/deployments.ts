import { z } from "zod";

export const deploymentStatusSchema = z.enum([
  "starting",
  "assuming-role",
  "installing",
  "synthesizing",
  "deploying",
  "capturing-outputs",
  "verifying",
  "succeeded",
  "failed",
  "rolled-back",
]);

export const deploymentOutputSchema = z.object({ key: z.string(), value: z.string() });

export const deploymentRunnerSchema = z.object({
  codeBuildProjectName: z.string(),
  buildId: z.string().optional(),
});

export const deploymentErrorSchema = z.object({ reason: z.string(), message: z.string() });

export const deploymentSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  changePlanId: z.string(),
  awsConnectionId: z.string(),
  requestedBy: z.string(),
  approvedBy: z.string(),
  trigger: z.enum(["approval", "redeploy"]).optional(),
  status: deploymentStatusSchema,
  runner: deploymentRunnerSchema,
  logsUrl: z.string().optional(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  outputs: z.array(deploymentOutputSchema),
  verificationStatus: z.enum(["not-run", "passed", "failed"]).optional(),
  error: deploymentErrorSchema.optional(),
  recoveryInformation: z.string().optional(),
});
export type DeploymentResponse = z.infer<typeof deploymentSchema>;

export const getDeploymentResponseSchema = z.object({ deployment: deploymentSchema });

export const listDeploymentsResponseSchema = z.object({ deployments: z.array(deploymentSchema) });
export type ListDeploymentsResponse = z.infer<typeof listDeploymentsResponseSchema>;
export type GetDeploymentResponse = z.infer<typeof getDeploymentResponseSchema>;
