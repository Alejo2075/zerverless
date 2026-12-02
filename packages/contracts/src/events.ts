import { workspaceTypeSchema } from "@zerverless/validation";
import { z } from "zod";

/**
 * Published when a workspace is created. No consumer ships with the engine
 * today; it exists so integrations can react without `services/identity`
 * knowing about them.
 */
export const workspaceCreatedEventSchema = z.object({
  workspaceId: z.string(),
  ownerId: z.string(),
  name: z.string(),
  type: workspaceTypeSchema,
  createdAt: z.string(),
});
export type WorkspaceCreatedEvent = z.infer<typeof workspaceCreatedEventSchema>;

/**
 * Published the first time a connection reaches `connected` (Phase 4 —
 * Connect). No consumer yet; Phase 5 (Discover) subscribes to kick off a first
 * discovery run. Carries no credential material, by design.
 */
export const awsAccountConnectedEventSchema = z.object({
  connectionId: z.string(),
  workspaceId: z.string(),
  awsAccountId: z.string(),
  allowedRegions: z.array(z.string()),
  deploymentEnabled: z.boolean(),
  connectedAt: z.string(),
});
export type AwsAccountConnectedEvent = z.infer<typeof awsAccountConnectedEventSchema>;

/**
 * Emitted from the `DiscoveryWorkflow` state machine's entry/terminal states
 * (ADR 018), not from the HTTP handler that starts the execution — so the
 * event timing reflects when work actually started/finished, not when it was
 * requested.
 */
export const discoveryStartedEventSchema = z.object({
  discoveryId: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  startedAt: z.string(),
});
export type DiscoveryStartedEvent = z.infer<typeof discoveryStartedEventSchema>;

export const discoveryCompletedEventSchema = z.object({
  discoveryId: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  status: z.enum(["completed", "failed"]),
  completedAt: z.string(),
});
export type DiscoveryCompletedEvent = z.infer<typeof discoveryCompletedEventSchema>;

/**
 * Emitted from the `GenerationWorkflow` state machine's terminal states
 * (same reasoning as `discoveryCompletedEventSchema` — ADR 018 precedent).
 * No consumer yet; published so a future phase (e.g. Optimize, or a
 * generation-history UI) can subscribe without a schema change.
 */
export const generationCompletedEventSchema = z.object({
  generatedProjectId: z.string(),
  generationSessionId: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  status: z.enum(["ready", "failed"]),
  completedAt: z.string(),
});
export type GenerationCompletedEvent = z.infer<typeof generationCompletedEventSchema>;

/**
 * Optimize's only path to a deployable change (ADR 034, ADR 008): Findings
 * never write a Change Plan directly, `services/insights` only ever
 * publishes this event, and `services/deployment` is the sole subscriber
 * that creates the actual `ChangePlan`. Enforces "every account change
 * goes through a Change Plan" as an inter-service contract, not just an
 * IAM restriction.
 */
export const optimizationCorrectionGeneratedEventSchema = z.object({
  findingId: z.string(),
  workspaceId: z.string(),
  projectId: z.string(),
  environmentName: z.string(),
  title: z.string(),
  summary: z.string(),
  s3Bucket: z.string(),
  s3Prefix: z.string(),
  applicationCodeChanges: z.array(z.object({ path: z.string(), sizeBytes: z.number() })),
  cdkChanges: z.array(z.object({ path: z.string(), sizeBytes: z.number() })),
  requestedBy: z.string(),
  generatedAt: z.string(),
});
export type OptimizationCorrectionGeneratedEvent = z.infer<
  typeof optimizationCorrectionGeneratedEventSchema
>;

/** services/deployment's reply so services/insights can set Finding.changePlanId — the only field it's ever allowed to write back (ADR 034). */
export const changePlanCreatedFromFindingEventSchema = z.object({
  findingId: z.string(),
  changePlanId: z.string(),
  workspaceId: z.string(),
});
export type ChangePlanCreatedFromFindingEvent = z.infer<typeof changePlanCreatedFromFindingEventSchema>;

export const EVENT_SOURCE = "zerverless.identity";
export const CONNECTIONS_EVENT_SOURCE = "zerverless.connections";
export const DISCOVERY_EVENT_SOURCE = "zerverless.discovery";
export const GENERATION_EVENT_SOURCE = "zerverless.generation";
export const DEPLOYMENT_EVENT_SOURCE = "zerverless.deployment";
export const INSIGHTS_EVENT_SOURCE = "zerverless.insights";
export const WORKSPACE_CREATED_DETAIL_TYPE = "WorkspaceCreated";
export const AWS_ACCOUNT_CONNECTED_DETAIL_TYPE = "AwsAccountConnected";
export const DISCOVERY_STARTED_DETAIL_TYPE = "DiscoveryStarted";
export const DISCOVERY_COMPLETED_DETAIL_TYPE = "DiscoveryCompleted";
export const GENERATION_COMPLETED_DETAIL_TYPE = "GenerationCompleted";
export const OPTIMIZATION_CORRECTION_GENERATED_DETAIL_TYPE = "OptimizationCorrectionGenerated";
export const CHANGE_PLAN_CREATED_FROM_FINDING_DETAIL_TYPE = "ChangePlanCreatedFromFinding";
