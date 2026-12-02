import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { FindingRepository } from "../repositories/finding-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  findings: FindingRepository;
}

export function createGetFindingHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const findingId = requirePathParameter(event, "findingId");
    const projectId = event.queryStringParameters?.projectId;
    const environmentName = event.queryStringParameters?.environmentName;
    if (!projectId || !environmentName) {
      throw new BadRequestError("MISSING_QUERY_PARAMS", "projectId and environmentName query params are required.");
    }

    const finding = await deps.findings.get(caller.workspaceId, projectId, environmentName, findingId);
    if (!finding) throw new NotFoundError(`Finding "${findingId}" was not found.`);

    return jsonResponse(200, { finding });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-get-finding");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createGetFindingHandler({
    memberships: new MembershipReader(table),
    findings: new FindingRepository(table),
  }),
);
