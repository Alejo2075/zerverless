import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import type { ProjectWithEnvironmentsResponse } from "@zerverless/contracts";
import {
  BadRequestError,
  NotFoundError,
  getAuthContext,
  jsonResponse,
  withErrorHandling,
} from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { toEnvironmentResponse } from "../http/environment-view.js";
import { EnvironmentRepository } from "../repositories/environment-repository.js";
import { MembershipRepository } from "../repositories/membership-repository.js";
import { ProjectRepository } from "../repositories/project-repository.js";

interface Deps {
  memberships: MembershipRepository;
  projects: ProjectRepository;
  environments: EnvironmentRepository;
}

export function createGetProjectHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    const projectId = event.pathParameters?.projectId;
    if (!workspaceId || !projectId) {
      throw new BadRequestError(
        "MISSING_PATH_PARAMETER",
        "workspaceId and projectId path parameters are required.",
      );
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "viewer");

    const project = await deps.projects.get(workspaceId, projectId);
    if (!project) throw new NotFoundError("Project not found.");

    const environments = await deps.environments.listForProject(workspaceId, projectId);
    const response: ProjectWithEnvironmentsResponse = {
      ...project,
      environments: environments.map(toEnvironmentResponse),
    };
    return jsonResponse(200, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-get-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createGetProjectHandler({
    memberships: new MembershipRepository(table),
    projects: new ProjectRepository(table),
    environments: new EnvironmentRepository(table),
  }),
);
