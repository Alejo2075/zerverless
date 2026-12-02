import {
  buildSessionName,
  createDocumentClient,
  createEventBridgeClient,
  publishEvent,
  Table,
} from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import { AWS_ACCOUNT_CONNECTED_DETAIL_TYPE, CONNECTIONS_EVENT_SOURCE } from "@zerverless/contracts";
import type { AwsAccountConnectedEvent } from "@zerverless/contracts";
import { assertTransition, isDeployable } from "@zerverless/domain";
import type { AwsConnection } from "@zerverless/domain";
import { ConflictError, jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry, getCorrelationId } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { createAwsProbe } from "../aws/aws-probe.js";
import { toConnectionResponse } from "../http/connection-view.js";
import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionRepository } from "../repositories/aws-connection-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { validateConnection } from "../validation/connection-validator.js";
import type { ConnectionProbe } from "../validation/probe.js";

interface Deps {
  memberships: MembershipReader;
  connections: AwsConnectionRepository;
  probe: ConnectionProbe;
  publish: (event: AwsAccountConnectedEvent) => Promise<void>;
}

export function createValidateAwsConnectionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "admin");
    const connectionId = requirePathParameter(event, "connectionId");

    const connection = await deps.connections.get(caller.workspaceId, connectionId);
    if (!connection) throw new NotFoundError("Connection not found.");
    if (connection.status === "revoked") {
      throw new ConflictError("CONNECTION_REVOKED", "A revoked connection cannot be validated.");
    }

    // Guards the state machine rather than assuming validation is always legal;
    // `revoked` is terminal and every other status can be re-validated.
    assertTransition(connection.status, "validating");

    const report = await validateConnection({
      connection,
      probe: deps.probe,
      sessionName: buildSessionName("validate", getCorrelationId(event)),
    });

    const wasConnected = connection.status === "connected" || connection.status === "degraded";
    const updated: AwsConnection = {
      ...connection,
      status: report.status,
      lastValidatedAt: report.validatedAt,
      lastValidation: report,
    };
    await deps.connections.save(updated);

    // Published on the transition into a working state, not on every successful
    // re-validation — Phase 5 subscribes to start a first discovery run, which
    // should not restart every time someone clicks Validate.
    const nowConnected = report.status === "connected" || report.status === "degraded";
    if (nowConnected && !wasConnected) {
      await deps.publish({
        connectionId: updated.id,
        workspaceId: updated.workspaceId,
        awsAccountId: updated.awsAccountId,
        allowedRegions: updated.allowedRegions,
        deploymentEnabled: isDeployable(updated),
        connectedAt: report.validatedAt,
      });
    }

    return jsonResponse(200, toConnectionResponse(updated, caller.role));
  };
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-validate-aws-connection");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);
const eventBridge = createEventBridgeClient();

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createValidateAwsConnectionHandler({
    memberships: new MembershipReader(table),
    connections: new AwsConnectionRepository(table),
    probe: createAwsProbe(),
    publish: (detail) =>
      publishEvent(eventBridge, {
        eventBusName: env.EVENT_BUS_NAME,
        source: CONNECTIONS_EVENT_SOURCE,
        detailType: AWS_ACCOUNT_CONNECTED_DETAIL_TYPE,
        detail,
      }),
  }),
);
