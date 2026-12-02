import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { DiscoveryRepository } from "../repositories/discovery-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  discoveries: DiscoveryRepository;
}

export function createGetDiscoveryHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const discoveryId = requirePathParameter(event, "discoveryId");

    const discovery = await deps.discoveries.get(caller.workspaceId, discoveryId);
    if (!discovery) {
      throw new NotFoundError(`Discovery "${discoveryId}" was not found.`);
    }

    return jsonResponse(200, { discovery });
  };
}

const env = loadDiscoveryServiceEnv();
const { logger } = createTelemetry("discovery-get-discovery");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/discovery",
  logger,
  createGetDiscoveryHandler({
    memberships: new MembershipReader(table),
    discoveries: new DiscoveryRepository(table),
  }),
);
