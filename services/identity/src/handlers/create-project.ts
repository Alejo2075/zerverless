import { randomUUID } from "node:crypto";

import { assertWorkspaceRole } from "@zerverless/auth";
import { createDocumentClient, Table } from "@zerverless/aws";
import { loadIdentityServiceEnv } from "@zerverless/config";
import { createProjectRequestSchema } from "@zerverless/contracts";
import type { ProjectWithEnvironmentsResponse } from "@zerverless/contracts";
import { ENVIRONMENT_NAMES, slugify } from "@zerverless/domain";
import type { Environment } from "@zerverless/domain";
import { BadRequestError, getAuthContext, jsonResponse, withErrorHandling } from "@zerverless/http";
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

export function createCreateProjectHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const auth = getAuthContext(event);
    const workspaceId = event.pathParameters?.workspaceId;
    if (!workspaceId) {
      throw new BadRequestError("MISSING_WORKSPACE_ID", "workspaceId path parameter is required.");
    }

    const callerMembership = await deps.memberships.get(workspaceId, auth.userId);
    assertWorkspaceRole(callerMembership, "admin");

    const body = createProjectRequestSchema.parse(JSON.parse(event.body ?? "{}"));
    const createdAt = new Date().toISOString();
    const project = {
      id: `proj_${randomUUID()}`,
      workspaceId,
      name: body.name,
      slug: slugify(body.name),
      createdAt,
    };
    await deps.projects.create(project);

    // Both MVP environments are created up front — nothing is configurable
    // per-environment until an AWS account is assigned (Phase 4 — Connect).
    const environments: Environment[] = [];
    for (const name of ENVIRONMENT_NAMES) {
      const environment: Environment = {
        projectId: project.id,
        workspaceId,
        name,
        status: "unconfigured",
        createdAt,
      };
      await deps.environments.create(environment);
      environments.push(environment);
    }

    const response: ProjectWithEnvironmentsResponse = {
      ...project,
      environments: environments.map(toEnvironmentResponse),
    };
    return jsonResponse(201, response);
  };
}

const env = loadIdentityServiceEnv();
const { logger } = createTelemetry("identity-create-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/identity",
  logger,
  createCreateProjectHandler({
    memberships: new MembershipRepository(table),
    projects: new ProjectRepository(table),
    environments: new EnvironmentRepository(table),
  }),
);
