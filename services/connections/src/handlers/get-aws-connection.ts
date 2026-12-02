import { createDocumentClient, Table } from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import type { LaunchContext } from "../http/connection-view.js";
import { toSetupResponse } from "../http/connection-view.js";
import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionRepository } from "../repositories/aws-connection-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { TEMPLATE_FILE_NAME } from "../template.js";

interface Deps {
  memberships: MembershipReader;
  connections: AwsConnectionRepository;
  launch: LaunchContext;
}

export function createGetAwsConnectionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const connectionId = requirePathParameter(event, "connectionId");

    const connection = await deps.connections.get(caller.workspaceId, connectionId);
    if (!connection) throw new NotFoundError("Connection not found.");

    // Returns setup details too — see toSetupResponse for why the launch URL
    // has to stay available long after creation.
    return jsonResponse(200, toSetupResponse(connection, caller.role, deps.launch));
  };
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-get-aws-connection");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createGetAwsConnectionHandler({
    memberships: new MembershipReader(table),
    connections: new AwsConnectionRepository(table),
    launch: {
      zerverlessAccountId: env.ZERVERLESS_ACCOUNT_ID,
      zerverlessStage: env.ZERVERLESS_STAGE,
      templateBaseUrl: env.TEMPLATE_BASE_URL,
      templateFileName: TEMPLATE_FILE_NAME,
    },
  }),
);
