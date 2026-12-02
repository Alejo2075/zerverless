import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { BadRequestError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { FindingRepository } from "../repositories/finding-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  findings: FindingRepository;
}

export function createListFindingsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const projectId = event.queryStringParameters?.projectId;
    const environmentName = event.queryStringParameters?.environmentName;
    const source = event.queryStringParameters?.source;
    if (!projectId || !environmentName) {
      throw new BadRequestError("MISSING_QUERY_PARAMS", "projectId and environmentName query params are required.");
    }

    let findings = await deps.findings.listForProjectEnvironment(caller.workspaceId, projectId, environmentName);
    if (source) findings = findings.filter((f) => f.source === source);
    findings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return jsonResponse(200, { findings });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-list-findings");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createListFindingsHandler({
    memberships: new MembershipReader(table),
    findings: new FindingRepository(table),
  }),
);
