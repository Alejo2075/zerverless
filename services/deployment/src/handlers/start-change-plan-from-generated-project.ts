import { randomUUID } from "node:crypto";

import { SFNClient } from "@aws-sdk/client-sfn";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import type { ChangePlan } from "@zerverless/domain";
import { BadRequestError, ConflictError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { GeneratedProjectReader } from "../repositories/generated-project-reader.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { startChangePlanValidation } from "../workflow/start-change-plan-validation.js";

interface Deps {
  memberships: MembershipReader;
  generatedProjects: GeneratedProjectReader;
  changePlans: ChangePlanRepository;
  sfn: SFNClient;
  validationWorkflowArn: string;
}

/**
 * Create's "Deploy" button now lands here (ADR 027) instead of triggering
 * CodeBuild directly (ADR 022's retired narrow path) — every account change,
 * Create included, goes through the Change Plan lifecycle. Create already
 * validated the freshly generated files once (its own GenerationWorkflow);
 * this re-validates the plan itself before it's ever shown for review,
 * since the review screen is the authoritative source of truth.
 */
export function createStartChangePlanFromGeneratedProjectHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const generatedProjectId = requirePathParameter(event, "generatedProjectId");

    const project = await deps.generatedProjects.get(caller.workspaceId, generatedProjectId);
    if (!project) {
      throw new NotFoundError(`Generated project "${generatedProjectId}" was not found.`);
    }
    if (project.status !== "ready") {
      throw new ConflictError("PROJECT_NOT_READY", "This project hasn't finished generating yet.");
    }
    if (!project.s3Bucket || !project.s3Prefix) {
      throw new BadRequestError("PROJECT_HAS_NO_CONTENT", "This project has no generated content to deploy.");
    }

    const now = new Date().toISOString();
    const plan: ChangePlan = {
      id: `cp_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      projectId: project.projectId,
      environmentName: project.environmentName,
      origin: "generation",
      originId: project.id,
      status: "draft",
      title: project.spec.summary || "Deploy generated project",
      summary: project.spec.summary,
      s3Bucket: project.s3Bucket,
      s3Prefix: project.s3Prefix,
      applicationCodeChanges: project.files,
      cdkChanges: [],
      configurationChanges: [],
      iamChanges: [],
      affectedResources: project.spec.resources.map((r) => r.logicalName),
      infrastructureDiff: [],
      estimatedAwsCostImpact: project.spec.estimatedAwsCostImpact,
      estimatedUsage: project.spec.estimatedUsage,
      deploymentSteps: [{ description: "Deploy the generated AWS CDK stack via CodeBuild." }],
      verificationSteps: [{ description: "Confirm CloudFormation reports the stack as UPDATE_COMPLETE/CREATE_COMPLETE." }],
      rollbackInformation: "CloudFormation automatically rolls back a failed deploy to the last stable stack state.",
      requestedBy: caller.userId,
      createdAt: now,
      updatedAt: now,
    };
    await deps.changePlans.create(plan);

    plan.status = "validating";
    await deps.changePlans.save(plan);
    await startChangePlanValidation(deps.sfn, deps.validationWorkflowArn, plan);

    return jsonResponse(202, { changePlan: plan });
  };
}

const env = loadDeploymentServiceEnv();
if (!env.CHANGE_PLAN_VALIDATION_WORKFLOW_ARN) {
  throw new Error("CHANGE_PLAN_VALIDATION_WORKFLOW_ARN must be set for this handler.");
}
const { logger } = createTelemetry("deployment-start-change-plan-from-generated-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createStartChangePlanFromGeneratedProjectHandler({
    memberships: new MembershipReader(table),
    generatedProjects: new GeneratedProjectReader(table),
    changePlans: new ChangePlanRepository(table),
    sfn: new SFNClient({}),
    validationWorkflowArn: env.CHANGE_PLAN_VALIDATION_WORKFLOW_ARN,
  }),
);
