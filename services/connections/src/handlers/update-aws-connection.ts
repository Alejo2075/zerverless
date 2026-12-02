import { createDocumentClient, Table } from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import { updateAwsConnectionRequestSchema } from "@zerverless/contracts";
import { assertConnectableRoleArn } from "@zerverless/domain";
import type { AwsConnection } from "@zerverless/domain";
import {
  BadRequestError,
  ConflictError,
  jsonResponse,
  NotFoundError,
  withErrorHandling,
} from "@zerverless/http";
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

export function createUpdateAwsConnectionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "admin");
    const connectionId = requirePathParameter(event, "connectionId");
    const body = updateAwsConnectionRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const existing = await deps.connections.get(caller.workspaceId, connectionId);
    if (!existing) throw new NotFoundError("Connection not found.");
    if (existing.status === "revoked") {
      throw new ConflictError("CONNECTION_REVOKED", "A revoked connection cannot be updated.");
    }

    const updated: AwsConnection = { ...existing };

    if (body.displayName !== undefined) updated.displayName = body.displayName;
    if (body.allowedRegions !== undefined) updated.allowedRegions = body.allowedRegions;

    // Both role ARNs are checked twice over: the name prefix here (so a pasted
    // ARN cannot point us at an unrelated role) and the account, since both
    // roles must live in the account this connection was created for.
    if (body.readRoleArn !== undefined) {
      assertSameAccount(assertConnectableRoleArn(body.readRoleArn, "read").accountId, existing);
      updated.readRoleArn = body.readRoleArn;
    }

    if (body.deploymentRoleArn !== undefined) {
      if (body.deploymentRoleArn === null) {
        delete updated.deploymentRoleArn;
      } else {
        assertSameAccount(
          assertConnectableRoleArn(body.deploymentRoleArn, "deployment").accountId,
          existing,
        );
        updated.deploymentRoleArn = body.deploymentRoleArn;
      }
    }

    // Any change to the roles invalidates what the last validation proved.
    const rolesChanged =
      updated.readRoleArn !== existing.readRoleArn ||
      updated.deploymentRoleArn !== existing.deploymentRoleArn;
    if (rolesChanged && updated.status !== "pending") {
      updated.status = "pending";
      delete updated.lastValidation;
      delete updated.lastValidatedAt;
    }

    await deps.connections.save(updated);
    return jsonResponse(200, toSetupResponse(updated, caller.role, deps.launch));
  };
}

function assertSameAccount(accountId: string, connection: AwsConnection): void {
  if (accountId !== connection.awsAccountId) {
    throw new BadRequestError(
      "ROLE_ACCOUNT_MISMATCH",
      `That role belongs to AWS account ${accountId}, but this connection is for ${connection.awsAccountId}.`,
    );
  }
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-update-aws-connection");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createUpdateAwsConnectionHandler({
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
