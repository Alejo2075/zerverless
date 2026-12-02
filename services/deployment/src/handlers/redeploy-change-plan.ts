import { CodeBuildClient } from "@aws-sdk/client-codebuild";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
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
 * Manual redeployment of a previously completed Change Plan — how a user
 * returns an environment to a known-good version (Phase 7). It is an
 * explicit, permission-checked action like approval (ADR 005/028): same
 * role requirement, same execution-time connection check. The plan itself
 * stays "completed"; the run is recorded as a new Deployment with trigger
 * "redeploy".
 */
export function createRedeployChangePlanHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const changePlanId = requirePathParameter(event, "changePlanId");

    const plan = await deps.changePlans.get(caller.workspaceId, changePlanId);
    if (!plan) throw new NotFoundError(`Change Plan "${changePlanId}" was not found.`);

    assertCanDeploy(caller, plan, "Redeploying");
    if (plan.status !== "completed") {
      throw new ConflictError(
        "CHANGE_PLAN_NOT_COMPLETED",
        "Only a Change Plan that completed successfully can be redeployed.",
      );
    }

    const target = await resolveDeployTarget(deps, caller.workspaceId, plan);
    await assertNoDeploymentInProgress(deps, caller.workspaceId, plan);

    const deployment = await startDeployment(deps, {
      caller,
      plan,
      target,
      trigger: "redeploy",
      now: new Date().toISOString(),
    });

    return jsonResponse(202, { changePlan: plan, deployment });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-redeploy-change-plan");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createRedeployChangePlanHandler({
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
