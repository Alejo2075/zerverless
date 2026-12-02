import { createDocumentClient, Table } from "@zerverless/aws";
import { loadInsightsServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { InvestigationRepository } from "../repositories/investigation-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  investigations: InvestigationRepository;
}

export function createGetInvestigationHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const investigationId = requirePathParameter(event, "investigationId");

    const investigation = await deps.investigations.get(caller.workspaceId, investigationId);
    if (!investigation) throw new NotFoundError(`Investigation "${investigationId}" was not found.`);

    return jsonResponse(200, { investigation });
  };
}

const env = loadInsightsServiceEnv();
const { logger } = createTelemetry("insights-get-investigation");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/insights",
  logger,
  createGetInvestigationHandler({
    memberships: new MembershipReader(table),
    investigations: new InvestigationRepository(table),
  }),
);
