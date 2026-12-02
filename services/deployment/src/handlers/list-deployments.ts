import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { DeploymentRepository } from "../repositories/deployment-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  deployments: DeploymentRepository;
}

/**
 * Deployment history (Phase 7), newest first. Optional query filters:
 * `projectId`, `environmentName`, `changePlanId`. Any workspace member can
 * read it.
 */
export function createListDeploymentsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const { projectId, environmentName, changePlanId } = event.queryStringParameters ?? {};

    const deployments = (await deps.deployments.listForWorkspace(caller.workspaceId))
      .filter((d) => !projectId || d.projectId === projectId)
      .filter((d) => !environmentName || d.environmentName === environmentName)
      .filter((d) => !changePlanId || d.changePlanId === changePlanId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

    return jsonResponse(200, { deployments });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-list-deployments");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createListDeploymentsHandler({
    memberships: new MembershipReader(table),
    deployments: new DeploymentRepository(table),
  }),
);
