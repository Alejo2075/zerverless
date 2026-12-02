import { createDocumentClient, Table } from "@zerverless/aws";
import { ALL_CHECKS } from "@zerverless/checks";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
}

export function createListChecksHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    await requireWorkspaceContext(event, deps.memberships, "viewer");
    return jsonResponse(200, { checks: ALL_CHECKS.map((check) => check.definition) });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-list-checks");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createListChecksHandler({ memberships: new MembershipReader(table) }),
);
