import { randomBytes, randomUUID } from "node:crypto";

import { createDocumentClient, Table } from "@zerverless/aws";
import { loadConnectionsServiceEnv } from "@zerverless/config";
import { createAwsConnectionRequestSchema } from "@zerverless/contracts";
import {
  CURRENT_TEMPLATE_VERSION,
  DEFAULT_BOOTSTRAP_QUALIFIER,
  expectedRoleArns,
} from "@zerverless/domain";
import type { AwsConnection } from "@zerverless/domain";
import { ConflictError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import type { LaunchContext } from "../http/connection-view.js";
import { toSetupResponse } from "../http/connection-view.js";
import { requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionRepository } from "../repositories/aws-connection-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";
import { TEMPLATE_FILE_NAME } from "../template.js";

interface Deps {
  memberships: MembershipReader;
  connections: AwsConnectionRepository;
  launch: LaunchContext;
}

/** 32 bytes, generated here and never accepted from the request (ADR 014). */
function generateExternalId(): string {
  return randomBytes(32).toString("base64url");
}

/** Matches the template's ConnectionSuffix pattern, `^[a-z0-9]{4,20}$`. */
function generateConnectionSuffix(): string {
  return randomBytes(6).toString("hex");
}

export function createCreateAwsConnectionHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "admin");
    const body = createAwsConnectionRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    // Scoped to this workspace on purpose: the same AWS account connected by a
    // different workspace is legitimate (an agency and its client), a second
    // connection to it from the same workspace is just confusing.
    const existing = await deps.connections.findByAwsAccount(body.awsAccountId);
    const duplicate = existing.find(
      (connection) =>
        connection.workspaceId === caller.workspaceId && connection.status !== "revoked",
    );
    if (duplicate) {
      throw new ConflictError(
        "ACCOUNT_ALREADY_CONNECTED",
        `AWS account ${body.awsAccountId} is already connected to this workspace as "${duplicate.displayName}".`,
      );
    }

    const connectionSuffix = generateConnectionSuffix();
    const connection: AwsConnection = {
      id: `conn_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      awsAccountId: body.awsAccountId,
      displayName: body.displayName,
      // Predicted from the template's fixed naming, so the customer does not
      // have to paste anything for the common path. Validation assumes the role
      // for real, so a wrong prediction surfaces as a failed check rather than
      // as a connection that appears to work.
      readRoleArn: expectedRoleArns({ awsAccountId: body.awsAccountId, connectionSuffix })
        .readRoleArn,
      externalId: generateExternalId(),
      connectionSuffix,
      templateVersion: CURRENT_TEMPLATE_VERSION,
      bootstrapQualifier: body.bootstrapQualifier ?? DEFAULT_BOOTSTRAP_QUALIFIER,
      costExplorerEnabled: body.enableCostExplorer,
      allowedRegions: body.allowedRegions,
      status: "pending",
      createdAt: new Date().toISOString(),
      createdBy: caller.userId,
    };

    await deps.connections.create(connection);
    return jsonResponse(201, toSetupResponse(connection, caller.role, deps.launch));
  };
}

const env = loadConnectionsServiceEnv();
const { logger } = createTelemetry("connections-create-aws-connection");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/connections",
  logger,
  createCreateAwsConnectionHandler({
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
