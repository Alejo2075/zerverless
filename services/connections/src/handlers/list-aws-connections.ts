import { createDocumentClient, Table } from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import type { ListAwsConnectionsResponse } from "@zerverless/contracts";
import { jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { toConnectionResponse } from "../http/connection-view.js";
import { requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionRepository } from "../repositories/aws-connection-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  connections: AwsConnectionRepository;
}

export function createListAwsConnectionsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    // Any member may see which accounts are connected; only admins act on them.
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const connections = await deps.connections.listForWorkspace(caller.workspaceId);

    const response: ListAwsConnectionsResponse = {
      connections: connections
        .filter((connection) => connection.status !== "revoked")
        .map((connection) => toConnectionResponse(connection, caller.role)),
    };
    return jsonResponse(200, response);
  };
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-list-aws-connections");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createListAwsConnectionsHandler({
    memberships: new MembershipReader(table),
    connections: new AwsConnectionRepository(table),
  }),
);
