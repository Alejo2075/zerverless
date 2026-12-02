import { CodeBuildClient } from "@aws-sdk/client-codebuild";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { assertChangePlanTransition, validationPassed } from "@zerverless/domain";
import { ConflictError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import {
  assertCanDeploy,
  assertNoDeploymentInProgress,
  resolveDeployTarget,
  startDeployment,
  type StartDeploymentDeps,
} from "../deployments/start-deployment.js";
import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionReader } from "../repositories/aws-connection-reader.js";
import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { DeploymentRepository } from "../repositories/deployment-repository.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps extends StartDeploymentDeps {
  memberships: MembershipReader;
  changePlans: ChangePlanRepository;
}

/**
 * The ADR 005 manual-approval gate — the only place a Change Plan can ever
 * become "approved", and immediately after, the only place a real
 * CodeBuild deploy run against the connected account can start (ADR 027).
 * Production requires "admin"; development only requires "member" — the
 * project/environment-scoped, production-stricter model ADR 028 specifies.
 * A plan whose validation failed (typecheck, tests, or synth) can't be
 * approved.
 */
export function createApproveChangePlanHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const changePlanId = requirePathParameter(event, "changePlanId");

    const plan = await deps.changePlans.get(caller.workspaceId, changePlanId);
    if (!plan) throw new NotFoundError(`Change Plan "${changePlanId}" was not found.`);

    assertCanDeploy(caller, plan, "Approving");
    assertChangePlanTransition(plan.status, "approved");
    if (!validationPassed(plan.validation)) {
      throw new ConflictError(
        "VALIDATION_FAILED",
        "This Change Plan didn't pass validation (typecheck, tests, and cdk synth) and can't be approved.",
      );
    }

    const target = await resolveDeployTarget(deps, caller.workspaceId, plan);
    await assertNoDeploymentInProgress(deps, caller.workspaceId, plan);

    const now = new Date().toISOString();
    const approvedPlan = { ...plan, status: "approved" as const, approvedBy: caller.userId, approvedAt: now, updatedAt: now };
    await deps.changePlans.save(approvedPlan);

    const deployment = await startDeployment(deps, {
      caller,
      plan: approvedPlan,
      target,
      trigger: "approval",
      now,
    });

    const deploying = { ...approvedPlan, status: "deploying" as const, deploymentId: deployment.id, updatedAt: now };
    await deps.changePlans.save(deploying);

    return jsonResponse(200, { changePlan: deploying, deployment });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-approve-change-plan");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createApproveChangePlanHandler({
    memberships: new MembershipReader(table),
    environments: new EnvironmentReader(table),
    connections: new AwsConnectionReader(table),
    changePlans: new ChangePlanRepository(table),
    deployments: new DeploymentRepository(table),
    codeBuild: new CodeBuildClient({}),
    codeBuildProjectName: env.DEPLOYMENT_DEPLOY_PROJECT_NAME,
    tableName: env.TABLE_NAME,
  }),
);
