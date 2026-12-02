import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { DriftFindingRepository } from "../repositories/drift-finding-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  driftFindings: DriftFindingRepository;
}

export function createListDriftFindingsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const projectId = requirePathParameter(event, "projectId");
    const environmentName = requirePathParameter(event, "environmentName");

    const findings = await deps.driftFindings.listForEnvironment(
      caller.workspaceId,
      projectId,
      environmentName,
    );

    return jsonResponse(200, { findings });
  };
}

const env = loadDiscoveryServiceEnv();
const { logger } = createTelemetry("discovery-list-drift-findings");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/discovery",
  logger,
  createListDriftFindingsHandler({
    memberships: new MembershipReader(table),
    driftFindings: new DriftFindingRepository(table),
  }),
);
