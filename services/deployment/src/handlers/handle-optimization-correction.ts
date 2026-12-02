import { randomUUID } from "node:crypto";

import { SFNClient } from "@aws-sdk/client-sfn";
import { createDocumentClient, createEventBridgeClient, publishEvent, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import {
  CHANGE_PLAN_CREATED_FROM_FINDING_DETAIL_TYPE,
  DEPLOYMENT_EVENT_SOURCE,
  type OptimizationCorrectionGeneratedEvent,
} from "@zerverless/contracts";
import type { ChangePlan } from "@zerverless/domain";
import { createTelemetry } from "@zerverless/observability";
import type { EventBridgeEvent } from "aws-lambda";

import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { startChangePlanValidation } from "../workflow/start-change-plan-validation.js";

interface Deps {
  changePlans: ChangePlanRepository;
  sfn: SFNClient;
  validationWorkflowArn: string;
  eventBus: ReturnType<typeof createEventBridgeClient>;
  eventBusName: string;
}

/**
 * The sole subscriber to Optimize's `OptimizationCorrectionGenerated` event
 * (ADR 034) — `services/insights` never writes a `ChangePlan` directly, only
 * ever publishes this. Replies with `ChangePlanCreatedFromFinding` so
 * `services/insights` can set `Finding.changePlanId` — the one field it's
 * ever allowed to learn back about a Change Plan it didn't create.
 */
export function createHandleOptimizationCorrectionHandler(deps: Deps) {
  return async (event: EventBridgeEvent<string, OptimizationCorrectionGeneratedEvent>): Promise<void> => {
    const detail = event.detail;
    const now = new Date().toISOString();

    const plan: ChangePlan = {
      id: `cp_${randomUUID()}`,
      workspaceId: detail.workspaceId,
      projectId: detail.projectId,
      environmentName: detail.environmentName,
      origin: "insights-optimize",
      originId: detail.findingId,
      status: "draft",
      title: detail.title,
      summary: detail.summary,
      s3Bucket: detail.s3Bucket,
      s3Prefix: detail.s3Prefix,
      applicationCodeChanges: detail.applicationCodeChanges,
      cdkChanges: detail.cdkChanges,
      configurationChanges: [],
      iamChanges: [],
      affectedResources: [],
      infrastructureDiff: [],
      estimatedAwsCostImpact: "",
      estimatedUsage: "",
      deploymentSteps: [{ description: "Deploy the corrected AWS CDK stack via CodeBuild." }],
      verificationSteps: [{ description: "Confirm CloudFormation reports the stack as UPDATE_COMPLETE." }],
      rollbackInformation: "CloudFormation automatically rolls back a failed deploy to the last stable stack state.",
      requestedBy: detail.requestedBy,
      createdAt: now,
      updatedAt: now,
    };
    await deps.changePlans.create(plan);

    plan.status = "validating";
    await deps.changePlans.save(plan);
    await startChangePlanValidation(deps.sfn, deps.validationWorkflowArn, plan);

    await publishEvent(deps.eventBus, {
      eventBusName: deps.eventBusName,
      source: DEPLOYMENT_EVENT_SOURCE,
      detailType: CHANGE_PLAN_CREATED_FROM_FINDING_DETAIL_TYPE,
      detail: { findingId: detail.findingId, changePlanId: plan.id, workspaceId: detail.workspaceId },
    });
  };
}

const env = loadDeploymentServiceEnv();
if (!env.CHANGE_PLAN_VALIDATION_WORKFLOW_ARN) {
  throw new Error("CHANGE_PLAN_VALIDATION_WORKFLOW_ARN must be set for this handler.");
}
createTelemetry("deployment-handle-optimization-correction");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = createHandleOptimizationCorrectionHandler({
  changePlans: new ChangePlanRepository(table),
  sfn: new SFNClient({}),
  validationWorkflowArn: env.CHANGE_PLAN_VALIDATION_WORKFLOW_ARN,
  eventBus: createEventBridgeClient(),
  eventBusName: env.EVENT_BUS_NAME,
});
