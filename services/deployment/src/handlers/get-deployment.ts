import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { DeploymentRepository } from "../repositories/deployment-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  deployments: DeploymentRepository;
}

export function createGetDeploymentHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const deploymentId = requirePathParameter(event, "deploymentId");

    const deployment = await deps.deployments.get(caller.workspaceId, deploymentId);
    if (!deployment) throw new NotFoundError(`Deployment "${deploymentId}" was not found.`);

    return jsonResponse(200, { deployment });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-get-deployment");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createGetDeploymentHandler({
    memberships: new MembershipReader(table),
    deployments: new DeploymentRepository(table),
  }),
);
