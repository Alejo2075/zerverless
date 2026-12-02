import { randomUUID } from "node:crypto";

import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadDiscoveryServiceEnv } from "@zerverless/config";
import { startDiscoveryRequestSchema } from "@zerverless/contracts";
import { isReadable } from "@zerverless/domain";
import type { Discovery } from "@zerverless/domain";
import { BadRequestError, ConflictError, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requireWorkspaceContext } from "../http/context.js";
import { AwsConnectionReader } from "../repositories/aws-connection-reader.js";
import { DiscoveryRepository } from "../repositories/discovery-repository.js";
import { EnvironmentReader } from "../repositories/environment-reader.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  environments: EnvironmentReader;
  connections: AwsConnectionReader;
  discoveries: DiscoveryRepository;
  sfn: SFNClient;
  stateMachineArn: string;
}

export function createStartDiscoveryHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "member");
    const body = startDiscoveryRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const environment = await deps.environments.get(
      caller.workspaceId,
      body.projectId,
      body.environmentName,
    );
    if (!environment?.awsConnectionId || !environment.region) {
      throw new BadRequestError(
        "ENVIRONMENT_NOT_CONFIGURED",
        "This environment has no AWS account connected yet.",
      );
    }

    const connection = await deps.connections.get(caller.workspaceId, environment.awsConnectionId);
    if (!connection || !isReadable(connection)) {
      throw new ConflictError(
        "CONNECTION_NOT_READABLE",
        "The connected AWS account is not currently readable — validate the connection first.",
      );
    }

    const discovery: Discovery = {
      id: `disc_${randomUUID()}`,
      workspaceId: caller.workspaceId,
      projectId: body.projectId,
      environmentName: body.environmentName,
      awsConnectionId: connection.id,
      status: "requested",
      startedAt: new Date().toISOString(),
    };
    await deps.discoveries.create(discovery);

    // Only non-secret identifiers cross into the Step Functions execution
    // input — every AWS-calling task assumes its own short-lived session from
    // these rather than passing credentials through execution state, which
    // Step Functions persists in its (customer-visible-to-us-only, but still
    // unnecessary) execution history (ADR 004/018).
    await deps.sfn.send(
      new StartExecutionCommand({
        stateMachineArn: deps.stateMachineArn,
        name: discovery.id,
        input: JSON.stringify({
          discoveryId: discovery.id,
          workspaceId: discovery.workspaceId,
          projectId: discovery.projectId,
          environmentName: discovery.environmentName,
          awsConnectionId: connection.id,
          roleArn: connection.readRoleArn,
          externalId: connection.externalId,
          region: environment.region,
        }),
      }),
    );

    return jsonResponse(202, { discovery });
  };
}

const env = loadDiscoveryServiceEnv();
if (!env.DISCOVERY_WORKFLOW_ARN) {
  throw new Error("DISCOVERY_WORKFLOW_ARN must be set for the start-discovery handler.");
}
const { logger } = createTelemetry("discovery-start-discovery");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/discovery",
  logger,
  createStartDiscoveryHandler({
    memberships: new MembershipReader(table),
    environments: new EnvironmentReader(table),
    connections: new AwsConnectionReader(table),
    discoveries: new DiscoveryRepository(table),
    sfn: new SFNClient({}),
    stateMachineArn: env.DISCOVERY_WORKFLOW_ARN,
  }),
);
