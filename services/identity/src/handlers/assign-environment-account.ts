import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import { assignEnvironmentAccountRequestSchema } from "@zerverless/contracts";
import { deriveEnvironmentStatus, ENVIRONMENT_NAMES, isReadable } from "@zerverless/domain";
import type { Environment, EnvironmentName } from "@zerverless/domain";
import {
  BadRequestError,
  ConflictError,
  getAuthContext,
  jsonResponse,
  NotFoundError,
  withErrorHandling,
} from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { toEnvironmentResponse } from "../http/environment-view.js";
import { AwsConnectionReader } from "../repositories/aws-connection-reader.js";
import { EnvironmentRepository } from "../repositories/environment-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";
import { ProjectRepository } from "../repositories/project-repository.js";

interface Deps {
  memberships: MembershipRepository;
  projects: ProjectRepository;
  environments: EnvironmentRepository;
  connections: AwsConnectionReader;
}

/**
 * Assigns an AWS account connection to one project environment.
 *
 * This lives in `services/identity`, not `services/connections`, because
 * Environment is identity's entity and ADR 007 forbids cross-service writes.
 * The connection is *read* directly from the shared table to validate it, which
 * ADR 007 explicitly allows and which avoids a synchronous call between
 * services for what is a single-item write.
 */
export function createAssignEnvironmentAccountHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const projectId = event.pathParameters?.projectId;
    const environmentName = event.pathParameters?.environmentName;
    if (!workspaceId || !projectId || !environmentName) {
      throw new BadRequestError(
        "MISSING_PATH_PARAMETER",
        "workspaceId, projectId and environmentName path parameters are required.",
      );
    }
    if (!ENVIRONMENT_NAMES.includes(environmentName as EnvironmentName)) {
      throw new BadRequestError(
        "UNKNOWN_ENVIRONMENT",
        `Unknown environment "${environmentName}". Supported: ${ENVIRONMENT_NAMES.join(", ")}.`,
      );
    }

    // Same bar as creating a project: pointing prod at a different AWS account
    // is an administrative act, not an everyday one.
    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const body = assignEnvironmentAccountRequestSchema.parse(JSON.parse(event.body ?? "{}"));

    const project = await deps.projects.get(workspaceId, projectId);
    if (!project) throw new NotFoundError("Project not found.");

    const environment = await deps.environments.get(
      workspaceId,
      projectId,
      environmentName as EnvironmentName,
    );
    if (!environment) throw new NotFoundError("Environment not found.");

    // Read within the caller's workspace only — a connection id from another
    // tenant simply does not resolve, so it cannot be borrowed by guessing one.
    const connection = await deps.connections.get(workspaceId, body.awsConnectionId);
    if (!connection) throw new NotFoundError("AWS connection not found in this workspace.");

    if (!isReadable(connection)) {
      throw new ConflictError(
        "CONNECTION_NOT_USABLE",
        `Connection "${connection.displayName}" is ${connection.status}. Validate it successfully before assigning it to an environment.`,
      );
    }

    if (!connection.allowedRegions.includes(body.region)) {
      throw new BadRequestError(
        "REGION_NOT_ALLOWED",
        `Connection "${connection.displayName}" does not cover ${body.region}. Its regions are: ${connection.allowedRegions.join(", ")}.`,
      );
    }

    const updated: Environment = {
      ...environment,
      awsConnectionId: connection.id,
      region: body.region,
      status: deriveEnvironmentStatus({ awsConnectionId: connection.id, region: body.region }),
    };
    await deps.environments.save(updated);

    return jsonResponse(200, toEnvironmentResponse(updated));
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-assign-environment-account");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createAssignEnvironmentAccountHandler({
    memberships: new MembershipRepository(table),
    projects: new ProjectRepository(table),
    environments: new EnvironmentRepository(table),
    connections: new AwsConnectionReader(table),
  }),
);
