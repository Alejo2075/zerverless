import { createDocumentClient, Table } from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import type { DeleteAwsConnectionResponse } from "@zerverless/contracts";
import { assertTransition } from "@zerverless/domain";
import { ConflictError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionRepository } from "../repositories/aws-connection-repository.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  connections: AwsConnectionRepository;
  environments: EnvironmentReader;
}

export function createDeleteAwsConnectionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "admin");
    const connectionId = requirePathParameter(event, "connectionId");

    const connection = await deps.connections.get(caller.workspaceId, connectionId);
    if (!connection) throw new NotFoundError("Connection not found.");

    // Refuses rather than cascading: silently unconfiguring someone's prod
    // environment is a worse outcome than an error telling them where it is used.
    const inUse = await deps.environments.listUsingConnection(caller.workspaceId, connectionId);
    if (inUse.length > 0) {
      const names = inUse.map((e) => `${e.projectId}/${e.name}`).join(", ");
      throw new ConflictError(
        "CONNECTION_IN_USE",
        `This connection is still assigned to ${names}. Assign a different account to those environments first.`,
      );
    }

    assertTransition(connection.status, "revoked");

    // Revoked, not deleted: the row is the record that this AWS account was
    // once connected and by whom, which matters for audit. Listing filters it
    // out, and duplicate detection ignores it so the account can be reconnected.
    await deps.connections.save({ ...connection, status: "revoked" });

    const response: DeleteAwsConnectionResponse = { id: connectionId, status: "revoked" };
    return jsonResponse(200, response);
  };
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-delete-aws-connection");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createDeleteAwsConnectionHandler({
    memberships: new MembershipReader(table),
    connections: new AwsConnectionRepository(table),
    environments: new EnvironmentReader(table),
  }),
);
