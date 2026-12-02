import { environmentNameSchema } from "@zerverless/validation";
import { z } from "zod";

import { deploymentSchema } from "./deployments.js";
import { generatedFileSchema } from "./generation.js";

export const changePlanStatusSchema = z.enum([
  "draft",
  "validating",
  "ready-for-review",
  "approved",
  "deploying",
  "verifying",
  "completed",
  "rejected",
  "failed",
  "cancelled",
]);

export const changePlanOriginSchema = z.enum(["generation", "insights-operate", "insights-optimize"]);

export const changePlanDiffEntrySchema = z.object({
  resourceType: z.string(),
  logicalId: z.string(),
  changeKind: z.enum(["add", "modify", "remove"]),
  detail: z.string(),
});

export const changePlanValidationResultSchema = z.object({
  cdkSynthPassed: z.boolean(),
  typeCheckPassed: z.boolean(),
  testsPassed: z.boolean(),
  messages: z.array(z.string()),
});

export const changePlanStepSchema = z.object({ description: z.string() });

export const changePlanErrorSchema = z.object({
  reason: z.string(),
  message: z.string(),
  recovery: z.string().optional(),
});

export const changePlanSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  origin: changePlanOriginSchema,
  originId: z.string(),
  status: changePlanStatusSchema,
  title: z.string(),
  summary: z.string(),
  s3Bucket: z.string(),
  s3Prefix: z.string(),
  applicationCodeChanges: z.array(generatedFileSchema),
  cdkChanges: z.array(generatedFileSchema),
  configurationChanges: z.array(generatedFileSchema),
  iamChanges: z.array(z.string()),
  affectedResources: z.array(z.string()),
  infrastructureDiff: z.array(changePlanDiffEntrySchema),
  validation: changePlanValidationResultSchema.optional(),
  estimatedAwsCostImpact: z.string(),
  estimatedUsage: z.string(),
  deploymentSteps: z.array(changePlanStepSchema),
  verificationSteps: z.array(changePlanStepSchema),
  rollbackInformation: z.string(),
  requestedBy: z.string(),
  approvedBy: z.string().optional(),
  approvedAt: z.string().optional(),
  deploymentId: z.string().optional(),
  completedAt: z.string().optional(),
  rejectedReason: z.string().optional(),
  error: changePlanErrorSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ChangePlanResponse = z.infer<typeof changePlanSchema>;

/**
 * Internal-only shape (never called directly from the browser — see
 * create-change-plan.ts) — the producing service (services/generation or
 * services/insights) has already done the lookup/generation work and hands
 * over fully-formed content. Keeps services/deployment decoupled from
 * GeneratedProject/Finding internals.
 */
export const createChangePlanRequestSchema = z.object({
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: environmentNameSchema,
  origin: changePlanOriginSchema,
  originId: z.string(),
  title: z.string(),
  summary: z.string(),
  s3Bucket: z.string(),
  s3Prefix: z.string(),
  applicationCodeChanges: z.array(generatedFileSchema).default([]),
  cdkChanges: z.array(generatedFileSchema).default([]),
  configurationChanges: z.array(generatedFileSchema).default([]),
  iamChanges: z.array(z.string()).default([]),
  affectedResources: z.array(z.string()).default([]),
  estimatedAwsCostImpact: z.string().default(""),
  estimatedUsage: z.string().default(""),
  deploymentSteps: z.array(changePlanStepSchema).default([]),
  verificationSteps: z.array(changePlanStepSchema).default([]),
  rollbackInformation: z.string().default(""),
  requestedBy: z.string(),
});
export type CreateChangePlanRequest = z.infer<typeof createChangePlanRequestSchema>;

export const createChangePlanResponseSchema = z.object({ changePlan: changePlanSchema });
export type CreateChangePlanResponse = z.infer<typeof createChangePlanResponseSchema>;

export const getChangePlanResponseSchema = z.object({ changePlan: changePlanSchema });
export type GetChangePlanResponse = z.infer<typeof getChangePlanResponseSchema>;

export const listChangePlansResponseSchema = z.object({ changePlans: z.array(changePlanSchema) });
export type ListChangePlansResponse = z.infer<typeof listChangePlansResponseSchema>;

export const approveChangePlanRequestSchema = z.object({ approvedBy: z.string() });
export type ApproveChangePlanRequest = z.infer<typeof approveChangePlanRequestSchema>;

export const approveChangePlanResponseSchema = z.object({
  changePlan: changePlanSchema,
  deployment: deploymentSchema,
});
export type ApproveChangePlanResponse = z.infer<typeof approveChangePlanResponseSchema>;

/** POST …/change-plans/{id}/redeploy — redeploys a completed plan; the plan itself is unchanged. */
export const redeployChangePlanResponseSchema = approveChangePlanResponseSchema;
export type RedeployChangePlanResponse = z.infer<typeof redeployChangePlanResponseSchema>;

export const rejectChangePlanRequestSchema = z.object({ reason: z.string().min(1).max(2000) });
export type RejectChangePlanRequest = z.infer<typeof rejectChangePlanRequestSchema>;

export const rejectChangePlanResponseSchema = z.object({ changePlan: changePlanSchema });
export type RejectChangePlanResponse = z.infer<typeof rejectChangePlanResponseSchema>;
