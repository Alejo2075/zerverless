import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { ListProjectsResponse } from "@zerverless/contracts";
import { BadRequestError, getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { MembershipRepository } from "../repositories/membership-repository.js";
import { ProjectRepository } from "../repositories/project-repository.js";

interface Deps {
  memberships: MembershipRepository;
  projects: ProjectRepository;
}

export function createListProjectsHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "viewer");

    const projects = await deps.projects.listForWorkspace(workspaceId);
    const response: ListProjectsResponse = { projects };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-list-projects");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createListProjectsHandler({
    memberships: new MembershipRepository(table),
    projects: new ProjectRepository(table),
  }),
);
