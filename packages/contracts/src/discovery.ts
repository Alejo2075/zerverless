import { environmentNameSchema } from "@zerverless/validation";
import { z } from "zod";

export const discoveryStatusSchema = z.enum([
  "requested",
  "assuming-role",
  "collecting",
  "normalizing",
  "building-relationships",
  "comparing-state",
  "storing",
  "producing-findings",
  "completed",
  "failed",
]);
export type DiscoveryStatusValue = z.infer<typeof discoveryStatusSchema>;

export const startDiscoveryRequestSchema = z.object({
  projectId: z.string(),
  environmentName: environmentNameSchema,
});
export type StartDiscoveryRequest = z.infer<typeof startDiscoveryRequestSchema>;

export const discoveryErrorSchema = z.object({
  reason: z.enum(["role-not-readable", "assume-role-failed", "workflow-error"]),
  message: z.string(),
});

export const discoveryResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  status: discoveryStatusSchema,
  resourceCounts: z.record(z.string(), z.number()).optional(),
  error: discoveryErrorSchema.optional(),
  startedAt: z.string(),
  completedAt: z.string().optional(),
});
export type DiscoveryResponse = z.infer<typeof discoveryResponseSchema>;

export const startDiscoveryResponseSchema = z.object({
  discovery: discoveryResponseSchema,
});
export type StartDiscoveryResponseValue = z.infer<typeof startDiscoveryResponseSchema>;

/** `get-discovery`'s handler wraps its response the same way `start-discovery` does. */
export const getDiscoveryResponseSchema = z.object({
  discovery: discoveryResponseSchema,
});
export type StartDiscoveryResponse = z.infer<typeof startDiscoveryResponseSchema>;

export const workloadResourceSchema = z.object({
  id: z.string(),
  arn: z.string(),
  service: z.enum([
    "lambda",
    "api-gateway",
    "dynamodb",
    "sqs",
    "eventbridge",
    "cloudwatch",
    "step-functions",
    "sns",
    "s3",
    "cognito",
  ]),
  type: z.string(),
  name: z.string(),
  region: z.string(),
  accountId: z.string(),
  tags: z.record(z.string(), z.string()),
  configuration: z.record(z.string(), z.unknown()),
  associationStatus: z.enum(["associated", "unassociated"]),
  projectId: z.string().optional(),
  environmentName: z.string().optional(),
  stackName: z.string().optional(),
  appName: z.string().optional(),
});
export type WorkloadResourceResponse = z.infer<typeof workloadResourceSchema>;

export const resourceRelationshipSchema = z.object({
  fromResourceId: z.string(),
  toResourceId: z.string(),
  kind: z.enum(["invokes", "triggers", "reads", "writes", "routes-to"]),
});
export type ResourceRelationshipResponse = z.infer<typeof resourceRelationshipSchema>;

export const workloadModelResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  resources: z.array(workloadResourceSchema),
  relationships: z.array(resourceRelationshipSchema),
  status: z.enum(["discovering", "ready", "failed"]),
  lastDiscoveryId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type WorkloadModelResponse = z.infer<typeof workloadModelResponseSchema>;

export const driftFindingResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  resourceId: z.string(),
  driftType: z.enum(["modified", "deleted", "unmanaged"]),
  expected: z.record(z.string(), z.unknown()).optional(),
  actual: z.record(z.string(), z.unknown()).optional(),
  detectedAt: z.string(),
  discoveryId: z.string(),
});
export type DriftFindingResponse = z.infer<typeof driftFindingResponseSchema>;

export const listDriftFindingsResponseSchema = z.object({
  findings: z.array(driftFindingResponseSchema),
});
export type ListDriftFindingsResponse = z.infer<typeof listDriftFindingsResponseSchema>;
