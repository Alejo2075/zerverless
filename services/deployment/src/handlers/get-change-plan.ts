import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDeploymentServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { ChangePlanRepository } from "../repositories/change-plan-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  changePlans: ChangePlanRepository;
}

export function createGetChangePlanHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const changePlanId = requirePathParameter(event, "changePlanId");

    const plan = await deps.changePlans.get(caller.workspaceId, changePlanId);
    if (!plan) throw new NotFoundError(`Change Plan "${changePlanId}" was not found.`);

    return jsonResponse(200, { changePlan: plan });
  };
}

const env = loadDeploymentServiceEnv();
const { logger } = createTelemetry("deployment-get-change-plan");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/deployment",
  logger,
  createGetChangePlanHandler({
    memberships: new MembershipReader(table),
    changePlans: new ChangePlanRepository(table),
  }),
);
