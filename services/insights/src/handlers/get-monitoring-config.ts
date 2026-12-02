import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { MonitoringConfigRepository } from "../repositories/monitoring-repository.js";

interface Deps {
  memberships: MembershipReader;
  configs: MonitoringConfigRepository;
}

export function createGetMonitoringConfigHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const projectId = event.queryStringParameters?.projectId;
    const environmentName = event.queryStringParameters?.environmentName;
    if (!projectId || !environmentName) {
      throw new BadRequestError("MISSING_QUERY_PARAMS", "projectId and environmentName query params are required.");
    }

    const config = await deps.configs.get(caller.workspaceId, projectId, environmentName);
    return jsonResponse(200, { config: config ?? null });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-get-monitoring-config");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createGetMonitoringConfigHandler({
    memberships: new MembershipReader(table),
    configs: new MonitoringConfigRepository(table),
  }),
);
