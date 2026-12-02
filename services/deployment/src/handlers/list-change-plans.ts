import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  changePlans: ChangePlanRepository;
}

export function createListChangePlansHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const projectId = event.queryStringParameters?.projectId;
    const environmentName = event.queryStringParameters?.environmentName;

    let changePlans = await deps.changePlans.listForWorkspace(caller.workspaceId);
    if (projectId) changePlans = changePlans.filter((p) => p.projectId === projectId);
    if (environmentName) changePlans = changePlans.filter((p) => p.environmentName === environmentName);
    changePlans.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return jsonResponse(200, { changePlans });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-list-change-plans");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createListChangePlansHandler({
    memberships: new MembershipReader(table),
    changePlans: new ChangePlanRepository(table),
  }),
);
